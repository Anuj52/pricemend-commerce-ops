from __future__ import annotations

import json
import os
import time
import uuid
from collections import deque
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv

# Load .env from pricemend_guard root without ever printing or exposing secrets
_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(_ROOT / ".env")

BASE_URL = os.getenv("PRICEMEND_BASE_URL", "https://pricemend.com").rstrip("/")
API_KEY = os.getenv("PRICEMEND_API_KEY", "").strip()


@dataclass
class TraceEvent:
    id: str
    timestamp: float
    channel: str  # "MCP" | "REST"
    operation: str
    status: int
    latency_ms: float
    quota_cost: str  # "0 (MCP)" | "REST"
    ok: bool
    request_preview: Any
    response_preview: Any
    error: str | None = None


class PricemendClient:
    """Hybrid live client for Pricemend REST API (/v1/...) and Remote MCP Server (/mcp)."""

    def __init__(self, base_url: str = BASE_URL, api_key: str = API_KEY) -> None:
        self.base_url = base_url.rstrip("/")
        self._api_key = api_key
        self._traces: deque[TraceEvent] = deque(maxlen=150)
        self._rpc_id = 0
        self._mcp_initialized = False
        self._mcp_server_info: dict[str, Any] = {}
        self._http = httpx.AsyncClient(
            timeout=httpx.Timeout(30.0, connect=10.0),
            headers={"User-Agent": "PricemendOpsCopilot/1.0"},
        )

    @property
    def configured(self) -> bool:
        return bool(self._api_key)

    def _auth_headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self._api_key}"}

    def _record(
        self,
        *,
        channel: str,
        operation: str,
        status: int,
        latency_ms: float,
        ok: bool,
        request_preview: Any,
        response_preview: Any,
        error: str | None = None,
    ) -> TraceEvent:
        ev = TraceEvent(
            id=uuid.uuid4().hex[:10],
            timestamp=time.time(),
            channel=channel,
            operation=operation,
            status=status,
            latency_ms=round(latency_ms, 1),
            quota_cost="0 (MCP)" if channel == "MCP" else "REST",
            ok=ok,
            request_preview=request_preview,
            response_preview=response_preview,
            error=error,
        )
        self._traces.appendleft(ev)
        return ev

    def get_traces(self, limit: int = 50) -> list[dict[str, Any]]:
        return [asdict(t) for t in list(self._traces)[:limit]]

    def clear_traces(self) -> None:
        self._traces.clear()

    # ------------------------------------------------------------------
    # REST API (/v1/...)
    # ------------------------------------------------------------------
    async def rest_json(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        json_body: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        url = f"{self.base_url}{path}"
        t0 = time.perf_counter()
        try:
            resp = await self._http.request(
                method.upper(),
                url,
                headers={**self._auth_headers(), "Accept": "application/json"},
                params=params,
                json=json_body,
            )
            elapsed = (time.perf_counter() - t0) * 1000
            try:
                data = resp.json()
            except Exception:
                data = {"raw": resp.text[:1000]}
            ok = 200 <= resp.status_code < 300
            self._record(
                channel="REST",
                operation=f"{method.upper()} {path}",
                status=resp.status_code,
                latency_ms=elapsed,
                ok=ok,
                request_preview=json_body if json_body is not None else params,
                response_preview=data if ok else data,
                error=None if ok else f"HTTP {resp.status_code}",
            )
            return {
                "ok": ok,
                "status": resp.status_code,
                "latency_ms": round(elapsed, 1),
                "data": data,
            }
        except Exception as exc:
            elapsed = (time.perf_counter() - t0) * 1000
            self._record(
                channel="REST",
                operation=f"{method.upper()} {path}",
                status=0,
                latency_ms=elapsed,
                ok=False,
                request_preview=json_body if json_body is not None else params,
                response_preview=None,
                error=str(exc),
            )
            return {"ok": False, "status": 0, "latency_ms": round(elapsed, 1), "error": str(exc), "data": None}

    async def rest_bytes(
        self,
        method: str,
        path: str,
        *,
        json_body: dict[str, Any] | None = None,
    ) -> tuple[bool, int, bytes, str, float]:
        url = f"{self.base_url}{path}"
        t0 = time.perf_counter()
        resp = await self._http.request(
            method.upper(),
            url,
            headers={**self._auth_headers(), "Accept": "application/pdf, application/json"},
            json=json_body,
        )
        elapsed = (time.perf_counter() - t0) * 1000
        ctype = resp.headers.get("content-type", "application/octet-stream")
        ok = 200 <= resp.status_code < 300
        self._record(
            channel="REST",
            operation=f"{method.upper()} {path}",
            status=resp.status_code,
            latency_ms=elapsed,
            ok=ok,
            request_preview=json_body,
            response_preview={"content_type": ctype, "bytes": len(resp.content)} if ok else resp.text[:500],
            error=None if ok else f"HTTP {resp.status_code}",
        )
        return ok, resp.status_code, resp.content, ctype, round(elapsed, 1)

    # ------------------------------------------------------------------
    # Remote Streamable HTTP MCP Client (https://pricemend.com/mcp)
    # ------------------------------------------------------------------
    def _next_id(self) -> int:
        self._rpc_id += 1
        return self._rpc_id

    @staticmethod
    def _parse_mcp_payload(content_type: str, text: str) -> dict[str, Any]:
        if "text/event-stream" in content_type:
            # Extract last or first JSON-RPC data frame
            for line in text.splitlines():
                if line.startswith("data:"):
                    raw = line[5:].strip()
                    if raw:
                        return json.loads(raw)
        return json.loads(text)

    @staticmethod
    def _extract_tool_result(rpc_resp: dict[str, Any]) -> Any:
        result = rpc_resp.get("result")
        if not isinstance(result, dict):
            return rpc_resp
        content = result.get("content")
        if isinstance(content, list) and content:
            first = content[0]
            if isinstance(first, dict) and first.get("type") == "text":
                txt = first.get("text", "")
                try:
                    return json.loads(txt)
                except Exception:
                    return {"text": txt}
        return result

    async def mcp_request(self, method: str, params: dict[str, Any] | None = None, *, label: str | None = None) -> dict[str, Any]:
        payload = {
            "jsonrpc": "2.0",
            "id": self._next_id(),
            "method": method,
            "params": params or {},
        }
        t0 = time.perf_counter()
        try:
            resp = await self._http.post(
                f"{self.base_url}/mcp",
                headers={
                    **self._auth_headers(),
                    "Content-Type": "application/json",
                    "Accept": "application/json, text/event-stream",
                },
                json=payload,
            )
            elapsed = (time.perf_counter() - t0) * 1000
            ctype = resp.headers.get("content-type", "")
            rpc_json = self._parse_mcp_payload(ctype, resp.text)
            has_rpc_error = "error" in rpc_json
            is_tool_error = bool(rpc_json.get("result", {}).get("isError"))
            ok = (200 <= resp.status_code < 300) and not has_rpc_error and not is_tool_error
            parsed = self._extract_tool_result(rpc_json) if method == "tools/call" else rpc_json.get("result")
            err_msg = None
            if has_rpc_error:
                err_msg = str(rpc_json["error"])
            elif is_tool_error:
                err_msg = str(parsed)
            elif not (200 <= resp.status_code < 300):
                err_msg = f"HTTP {resp.status_code}"

            self._record(
                channel="MCP",
                operation=label or method,
                status=resp.status_code,
                latency_ms=elapsed,
                ok=ok,
                request_preview=params,
                response_preview=parsed,
                error=err_msg,
            )
            return {
                "ok": ok,
                "status": resp.status_code,
                "latency_ms": round(elapsed, 1),
                "parsed": parsed,
                "raw": rpc_json,
                "error": err_msg,
            }
        except Exception as exc:
            elapsed = (time.perf_counter() - t0) * 1000
            self._record(
                channel="MCP",
                operation=label or method,
                status=0,
                latency_ms=elapsed,
                ok=False,
                request_preview=params,
                response_preview=None,
                error=str(exc),
            )
            return {"ok": False, "status": 0, "latency_ms": round(elapsed, 1), "parsed": None, "raw": None, "error": str(exc)}

    async def mcp_initialize(self) -> dict[str, Any]:
        res = await self.mcp_request(
            "initialize",
            {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {"name": "pricemend-ops-copilot", "version": "1.0.0"},
            },
            label="mcp:initialize",
        )
        if res["ok"] and isinstance(res["parsed"], dict):
            self._mcp_initialized = True
            self._mcp_server_info = res["parsed"].get("serverInfo", {})
        return res

    async def mcp_list_tools(self) -> dict[str, Any]:
        if not self._mcp_initialized:
            await self.mcp_initialize()
        return await self.mcp_request("tools/list", {}, label="mcp:tools/list")

    async def mcp_call_tool(self, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        # Strip None values so optional MCP params stay clean
        cleaned = {k: v for k, v in arguments.items() if v is not None and v != ""}
        return await self.mcp_request(
            "tools/call",
            {"name": name, "arguments": cleaned},
            label=f"mcp:{name}",
        )

    async def close(self) -> None:
        await self._http.aclose()

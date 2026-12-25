"""Shared minimal helper for standalone Pricemend scenario scripts."""
from __future__ import annotations

import json
import os
import time
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")

BASE_URL = os.getenv("PRICEMEND_BASE_URL", "https://pricemend.com").rstrip("/")
API_KEY = os.getenv("PRICEMEND_API_KEY", "").strip()

if not API_KEY:
    raise RuntimeError("PRICEMEND_API_KEY missing from .env")


def _headers(extra: dict[str, str] | None = None) -> dict[str, str]:
    h = {
        "Authorization": f"Bearer {API_KEY}",
        "User-Agent": "PricemendWorkbench/1.0",
    }
    if extra:
        h.update(extra)
    return h


def rest(method: str, path: str, *, params: dict[str, Any] | None = None, body: dict[str, Any] | None = None) -> dict[str, Any]:
    t0 = time.perf_counter()
    with httpx.Client(timeout=30.0) as client:
        r = client.request(
            method.upper(),
            f"{BASE_URL}{path}",
            headers=_headers({"Accept": "application/json"}),
            params=params,
            json=body,
        )
    ms = round((time.perf_counter() - t0) * 1000, 1)
    try:
        data = r.json()
    except Exception:
        data = {"raw": r.text[:400]}
    return {"ok": 200 <= r.status_code < 300, "status": r.status_code, "ms": ms, "data": data}


def rest_pdf(path: str, body: dict[str, Any], out_path: Path) -> dict[str, Any]:
    t0 = time.perf_counter()
    with httpx.Client(timeout=30.0) as client:
        r = client.post(
            f"{BASE_URL}{path}",
            headers=_headers({"Accept": "application/pdf, application/json"}),
            json=body,
        )
    ms = round((time.perf_counter() - t0) * 1000, 1)
    ok = 200 <= r.status_code < 300 and r.content.startswith(b"%PDF")
    if ok:
        out_path.write_bytes(r.content)
    return {
        "ok": ok,
        "status": r.status_code,
        "ms": ms,
        "bytes": len(r.content),
        "content_type": r.headers.get("content-type"),
        "saved_to": str(out_path) if ok else None,
        "error": None if ok else r.text[:300],
    }


def mcp(tool_name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    payload = {
        "jsonrpc": "2.0",
        "id": int(time.time() * 1000) % 100000,
        "method": "tools/call",
        "params": {"name": tool_name, "arguments": arguments},
    }
    t0 = time.perf_counter()
    with httpx.Client(timeout=30.0) as client:
        r = client.post(
            f"{BASE_URL}/mcp",
            headers=_headers({
                "Content-Type": "application/json",
                "Accept": "application/json, text/event-stream",
            }),
            json=payload,
        )
    ms = round((time.perf_counter() - t0) * 1000, 1)
    ctype = r.headers.get("content-type", "")
    raw_text = r.text
    rpc = {}
    if "text/event-stream" in ctype:
        for line in raw_text.splitlines():
            if line.startswith("data:"):
                rpc = json.loads(line[5:].strip())
                break
    else:
        rpc = json.loads(raw_text)

    result = rpc.get("result", {})
    parsed = result
    content = result.get("content") if isinstance(result, dict) else None
    if isinstance(content, list) and content and isinstance(content[0], dict) and content[0].get("type") == "text":
        txt = content[0].get("text", "")
        try:
            parsed = json.loads(txt)
        except Exception:
            parsed = {"text": txt}

    ok = (200 <= r.status_code < 300) and ("error" not in rpc) and not (isinstance(result, dict) and result.get("isError"))
    return {"ok": ok, "status": r.status_code, "ms": ms, "data": parsed}

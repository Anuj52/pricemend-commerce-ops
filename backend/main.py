from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field

from .pricemend_client import PricemendClient

client = PricemendClient()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if client.configured:
        await client.mcp_initialize()
    yield
    await client.close()


app = FastAPI(
    title="Pricemend Commerce Ops Copilot",
    version="1.0.0",
    description="Customer-facing Commerce Ops app powered by Pricemend REST API (/v1) + 30-tool Remote MCP Server (/mcp).",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ------------------------------------------------------------------
# Request Models
# ------------------------------------------------------------------
class ManifestItem(BaseModel):
    description: str
    hts_code: str | None = None
    value: float = Field(..., gt=0)
    quantity: float | None = 1
    brand: str | None = None
    model: str | None = None
    upc: str | None = None


class ShieldAnalyzeIn(BaseModel):
    origin: str = "CN"
    mode: str = "ocean"
    claim_preference: bool = False
    compare_destinations: list[str] = Field(default_factory=lambda: ["US", "GB", "DE", "FR"])
    return_country: str = "DE"
    items: list[ManifestItem]


class RecoveryAnalyzeIn(BaseModel):
    receipt_text: str
    retailer_id: str | None = None
    purchase_date: str | None = None
    delivery_date: str | None = None
    member: bool = False
    country: str = "US"
    dispute_network: str = "visa"
    dispute_type: str = "not_as_described"
    amount: float | None = None
    draft_notice: bool = True


class EvidencePdfIn(BaseModel):
    retailer_id: str | None = None
    descriptor: str | None = None
    purchase_date: str
    delivery_date: str | None = None
    acted_on: str | None = None
    dispute_type: str = "returned"
    format: str = "visa_ce3"
    amount: float | None = None
    currency: str | None = "USD"
    country: str | None = "US"
    order_id: str | None = None
    case_id: str | None = None
    tracking_number: str | None = None
    delivery_proof_note: str | None = None


class GuardrailItem(BaseModel):
    description: str
    price: float = Field(..., gt=0)
    quantity: int = 1
    category: str | None = None
    condition: str = "new"
    final_sale: bool | None = None
    opened: bool | None = None


class CompetingOffer(BaseModel):
    retailer_id: str
    price: float = Field(..., gt=0)
    shipping: float = 0.0
    currency: str = "USD"


class AgentGuardIn(BaseModel):
    retailer_id: str = "best_buy"
    country: str = "DE"
    channel: str = "online"
    member: bool = False
    return_probability: float = 0.25
    items: list[GuardrailItem]
    competing_offers: list[CompetingOffer] = Field(default_factory=list)


class McpToolCallIn(BaseModel):
    name: str
    arguments: dict[str, Any] = Field(default_factory=dict)


class McpChainIn(BaseModel):
    preset: str  # "import_preflight" | "recovery_audit" | "agentic_checkout"


# ------------------------------------------------------------------
# Core Telemetry & Usage
# ------------------------------------------------------------------
@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "configured": client.configured,
        "base_url": client.base_url,
        "mcp_initialized": client._mcp_initialized,
        "mcp_server_info": client._mcp_server_info,
    }


@app.get("/api/usage")
async def get_usage():
    if not client.configured:
        raise HTTPException(status_code=500, detail="PRICEMEND_API_KEY not configured")
    res = await client.rest_json("GET", "/v1/usage")
    return res


@app.get("/api/traces")
async def get_traces(limit: int = 50):
    return {"traces": client.get_traces(limit=limit)}


@app.delete("/api/traces")
async def clear_traces():
    client.clear_traces()
    return {"cleared": True}


# ------------------------------------------------------------------
# Workflow 1: Cross-Border Importer & Reseller Shield
# ------------------------------------------------------------------
@app.post("/api/shield/analyze")
async def shield_analyze(payload: ShieldAnalyzeIn):
    if not payload.items:
        raise HTTPException(status_code=400, detail="At least one manifest item is required")

    # 1. REST POST /v1/tariff/invoice — batch multi-line US duty + auto HTS classification
    invoice_lines = [
        {
            "description": item.description,
            "hts_code": item.hts_code or None,
            "value": item.value,
            "quantity": item.quantity,
        }
        for item in payload.items
    ]
    invoice_task = client.rest_json(
        "POST",
        "/v1/tariff/invoice",
        json_body={
            "origin": payload.origin,
            "mode": payload.mode,
            "claim_preference": payload.claim_preference,
            "lines": invoice_lines,
        },
    )

    # 2. REST POST /v1/recalls/check/batch — batch CPSC/FDA/NHTSA recall screening
    recall_items = [
        {
            k: v
            for k, v in {
                "title": item.description,
                "brand": item.brand,
                "model": item.model,
                "upc": item.upc,
            }.items()
            if v
        }
        for item in payload.items
    ]
    recalls_task = client.rest_json(
        "POST",
        "/v1/recalls/check/batch",
        json_body={"items": recall_items},
    )

    invoice_res, recalls_res = await asyncio.gather(invoice_task, recalls_task)

    # Extract lead HTS code from invoice response (or user input) for zero-quota MCP multi-market comparison
    lead_item = payload.items[0]
    lead_hts = lead_item.hts_code
    if not lead_hts and invoice_res.get("ok") and isinstance(invoice_res.get("data"), dict):
        lines_out = invoice_res["data"].get("lines") or []
        if lines_out and isinstance(lines_out[0], dict):
            lead_hts = lines_out[0].get("hts_code") or (lines_out[0].get("classification") or {}).get("hts_code")

    # 3. MCP import_duty (0 quota!) across target markets + MCP landed_return_cost (0 quota!)
    market_comparisons: list[dict[str, Any]] = []
    if lead_hts:
        duty_tasks = [
            client.mcp_call_tool(
                "import_duty",
                {
                    "hts_code": lead_hts,
                    "origin": payload.origin,
                    "destination": dest,
                    "value": lead_item.value,
                    "mode": payload.mode,
                    "claim_preference": payload.claim_preference,
                },
            )
            for dest in payload.compare_destinations
        ]
        duty_results = await asyncio.gather(*duty_tasks)
        for dest, dres in zip(payload.compare_destinations, duty_results):
            market_comparisons.append(
                {
                    "destination": dest,
                    "ok": dres["ok"],
                    "latency_ms": dres["latency_ms"],
                    "data": dres["parsed"],
                    "error": dres["error"],
                }
            )

    landed_return = await client.mcp_call_tool(
        "landed_return_cost",
        {
            "country": payload.return_country,
            "item_price": lead_item.value,
            "outbound_shipping": 18.0,
            "return_carrier_cost": 22.0,
            "reason": "change_of_mind",
        },
    )

    return {
        "lead_hts": lead_hts,
        "invoice": invoice_res,
        "recalls": recalls_res,
        "market_comparisons": market_comparisons,
        "landed_return_cost": landed_return,
    }


@app.get("/api/shield/latest-recalls")
async def latest_recalls(days: int = 30, limit: int = 8):
    return await client.rest_json("GET", "/v1/recalls/latest", params={"days": days, "limit": limit})


# ------------------------------------------------------------------
# Workflow 2: Receipt-to-Recovery & Dispute Defense
# ------------------------------------------------------------------
@app.post("/api/recovery/analyze")
async def recovery_analyze(payload: RecoveryAnalyzeIn):
    # 1. MCP parse_receipt (0 quota!)
    parsed_res = await client.mcp_call_tool(
        "parse_receipt",
        {
            "text": payload.receipt_text,
            "retailer_id": payload.retailer_id,
            "purchase_date": payload.purchase_date,
            "delivery_date": payload.delivery_date,
            "member": payload.member,
        },
    )
    parsed_data = parsed_res.get("parsed") if isinstance(parsed_res.get("parsed"), dict) else {}

    detected_retailer = payload.retailer_id or parsed_data.get("retailer_id") or (parsed_data.get("retailer") or {}).get("id")
    detected_purchase_date = payload.purchase_date or parsed_data.get("purchase_date") or "2026-12-10"
    detected_items = parsed_data.get("items") or parsed_data.get("line_items") or []
    detected_total = payload.amount or parsed_data.get("total") or parsed_data.get("subtotal")

    # 2. Parallel zero-quota MCP calls: merchant_score, check_recall (per item up to 4), decide_dispute, draft_statutory_notice
    tasks: dict[str, Any] = {}
    if detected_retailer:
        tasks["merchant_score"] = client.mcp_call_tool("merchant_score", {"retailer_id": detected_retailer})

    tasks["dispute_decision"] = client.mcp_call_tool(
        "decide_dispute",
        {
            "purchase_date": detected_purchase_date,
            "network": payload.dispute_network,
            "retailer_id": detected_retailer,
            "amount": detected_total,
            "stage": "dispute",
        },
    )

    if payload.draft_notice:
        first_desc = None
        if detected_items and isinstance(detected_items[0], dict):
            first_desc = detected_items[0].get("description") or detected_items[0].get("name")
        tasks["statutory_notice"] = client.mcp_call_tool(
            "draft_statutory_notice",
            {
                "country": payload.country,
                "reason": "faulty" if payload.dispute_type == "not_as_described" else "withdrawal",
                "retailer_id": detected_retailer,
                "order_date": detected_purchase_date,
                "delivery_date": payload.delivery_date,
                "item_description": first_desc or "Purchased item from receipt",
                "price_paid": detected_total,
            },
        )

    recall_tasks = []
    for item in detected_items[:4]:
        if isinstance(item, dict):
            title = item.get("description") or item.get("name") or item.get("raw")
            if title:
                recall_tasks.append(
                    client.mcp_call_tool(
                        "check_recall",
                        {
                            "receipt_line": str(title),
                            "retailer_id": detected_retailer,
                            "purchase_date": detected_purchase_date,
                        },
                    )
                )

    keys = list(tasks.keys())
    results = await asyncio.gather(*tasks.values(), *recall_tasks)
    out = {k: results[i] for i, k in enumerate(keys)}
    item_recalls = results[len(keys) :]

    return {
        "detected_retailer": detected_retailer,
        "detected_purchase_date": detected_purchase_date,
        "detected_total": detected_total,
        "parsed_receipt": parsed_res,
        "merchant_score": out.get("merchant_score"),
        "dispute_decision": out.get("dispute_decision"),
        "statutory_notice": out.get("statutory_notice"),
        "item_recalls": item_recalls,
    }


@app.post("/api/recovery/evidence-pdf")
async def recovery_evidence_pdf(payload: EvidencePdfIn):
    body = {k: v for k, v in payload.model_dump().items() if v is not None and v != ""}
    ok, status, content, ctype, _elapsed = await client.rest_bytes(
        "POST", "/v1/disputes/evidence-bundle.pdf", json_body=body
    )
    if not ok:
        raise HTTPException(status_code=status or 502, detail=content.decode("utf-8", errors="replace")[:500])
    return Response(
        content=content,
        media_type="application/pdf" if "pdf" in ctype else ctype,
        headers={"Content-Disposition": 'attachment; filename="pricemend-evidence-bundle.pdf"'},
    )


# ------------------------------------------------------------------
# Workflow 3: Agentic Checkout Guardrail
# ------------------------------------------------------------------
@app.post("/api/agent/checkout-guard")
async def agent_checkout_guard(payload: AgentGuardIn):
    items_list = [item.model_dump(exclude_none=True) for item in payload.items]
    guard_task = client.mcp_call_tool(
        "checkout_guardrail",
        {
            "items": items_list,
            "retailer_id": payload.retailer_id,
            "country": payload.country,
            "channel": payload.channel,
            "member": payload.member,
        },
    )
    disclosure_task = client.mcp_call_tool(
        "checkout_disclosure",
        {
            "country": payload.country,
            "retailer_id": payload.retailer_id,
        },
    )
    ucp_task = client.mcp_call_tool(
        "ucp_actions",
        {
            "retailer_id": payload.retailer_id,
            "country": payload.country,
        },
    )

    coros = [guard_task, disclosure_task, ucp_task]
    if payload.competing_offers:
        coros.append(
            client.mcp_call_tool(
                "compare_offers",
                {
                    "offers": [o.model_dump() for o in payload.competing_offers],
                    "return_probability": payload.return_probability,
                },
            )
        )

    results = await asyncio.gather(*coros)
    return {
        "checkout_guardrail": results[0],
        "checkout_disclosure": results[1],
        "ucp_actions": results[2],
        "compare_offers": results[3] if len(results) > 3 else None,
    }


# ------------------------------------------------------------------
# Workflow 4: Live MCP Client & Tool-Trace Console
# ------------------------------------------------------------------
@app.get("/api/mcp/tools")
async def mcp_tools():
    res = await client.mcp_list_tools()
    tools = (res.get("parsed") or {}).get("tools", []) if isinstance(res.get("parsed"), dict) else []
    return {
        "ok": res["ok"],
        "latency_ms": res["latency_ms"],
        "count": len(tools),
        "tools": tools,
        "server_info": client._mcp_server_info,
    }


@app.post("/api/mcp/call")
async def mcp_call(payload: McpToolCallIn):
    return await client.mcp_call_tool(payload.name, payload.arguments)


@app.post("/api/mcp/chain")
async def mcp_chain(payload: McpChainIn):
    steps: list[dict[str, Any]] = []

    if payload.preset == "import_preflight":
        s1 = await client.mcp_call_tool("search_hts_codes", {"query": "lithium ion power bank", "limit": 3})
        steps.append({"step": "1. search_hts_codes", "result": s1})
        hts = "8507.60.0020"
        if isinstance(s1.get("parsed"), dict):
            hits = s1["parsed"].get("results") or s1["parsed"].get("codes") or []
            if hits and isinstance(hits[0], dict) and hits[0].get("hts_code"):
                hts = hits[0]["hts_code"]
        s2 = await client.mcp_call_tool("lookup_hts_code", {"hts_code": hts})
        steps.append({"step": f"2. lookup_hts_code ({hts})", "result": s2})
        s3 = await client.mcp_call_tool(
            "import_check",
            {"origin": "CN", "value": 4500, "hts_code": hts, "description": "Anker 10000mAh Power Bank A1263"},
        )
        steps.append({"step": "3. import_check (duty + recall)", "result": s3})
        s4 = await client.mcp_call_tool(
            "landed_return_cost",
            {"country": "DE", "item_price": 89.99, "outbound_shipping": 15.0, "return_carrier_cost": 22.0, "reason": "change_of_mind"},
        )
        steps.append({"step": "4. landed_return_cost (DE)", "result": s4})

    elif payload.preset == "recovery_audit":
        s1 = await client.mcp_call_tool("find_store", {"query": "Best Buy"})
        steps.append({"step": "1. find_store (Best Buy)", "result": s1})
        s2 = await client.mcp_call_tool("merchant_score", {"retailer_id": "best_buy"})
        steps.append({"step": "2. merchant_score (best_buy)", "result": s2})
        s3 = await client.mcp_call_tool("return_deadline", {"store": "best_buy", "purchased": "2026-12-12", "channel": "online", "member": False})
        steps.append({"step": "3. return_deadline (best_buy)", "result": s3})
        s4 = await client.mcp_call_tool("statutory_rights", {"country": "GB"})
        steps.append({"step": "4. statutory_rights (GB)", "result": s4})

    elif payload.preset == "agentic_checkout":
        s1 = await client.mcp_call_tool(
            "checkout_guardrail",
            {
                "retailer_id": "best_buy",
                "country": "US",
                "channel": "online",
                "items": [
                    {"description": "Sony WH-1000XM5 Headphones", "price": 349.99, "condition": "open_box"},
                    {"description": "DJI Mini 4 Pro Drone", "price": 759.00, "condition": "new"},
                ],
            },
        )
        steps.append({"step": "1. checkout_guardrail", "result": s1})
        s2 = await client.mcp_call_tool(
            "compare_offers",
            {
                "offers": [
                    {"retailer_id": "best_buy", "price": 349.99, "shipping": 0},
                    {"retailer_id": "amazon", "price": 359.00, "shipping": 0},
                    {"retailer_id": "target", "price": 354.99, "shipping": 0},
                ],
                "return_probability": 0.25,
            },
        )
        steps.append({"step": "2. compare_offers", "result": s2})
        s3 = await client.mcp_call_tool("checkout_disclosure", {"country": "DE", "retailer_id": "amazon"})
        steps.append({"step": "3. checkout_disclosure (DE)", "result": s3})
        s4 = await client.mcp_call_tool("coverage", {})
        steps.append({"step": "4. coverage", "result": s4})
    else:
        raise HTTPException(status_code=400, detail=f"Unknown chain preset: {payload.preset}")

    return {"preset": payload.preset, "steps": steps}

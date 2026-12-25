# Pricemend Commerce Ops Workbench

A customer-facing full-stack commerce operations tool built on top of **Pricemend's REST API (`/v1/...`)** and **30-tool Remote MCP Server (`/mcp`)**.

Built with **FastAPI** + **React / Vite / TypeScript** using a hybrid architecture: read-only interactive workflows run over the zero-quota Streamable HTTP MCP server, while batch, invoice, and binary PDF workflows run over REST.

## What's Inside

- **`backend/pricemend_client.py`** — Async `httpx` client implementing both:
  - Streamable HTTP JSON-RPC 2.0 client for `https://pricemend.com/mcp` (handles `text/event-stream` and JSON responses, parses `tools/list` and `tools/call`).
  - REST client for `https://pricemend.com/v1/...` (JSON + binary PDF streaming).
  - In-memory request trace ring buffer recording channel (`MCP` vs `REST`), status, latency, and payloads.
- **`backend/main.py`** — FastAPI app exposing 4 workflow APIs + live `/api/traces` and `/api/usage`.
- **`frontend/`** — Light-mode React + TypeScript workbench with 4 views:
  1. **MCP Explorer**: Live `tools/list` across all 30 MCP tools with auto-generated parameter forms from each tool's `inputSchema`, plus a live request log.
  2. **Imports & Recalls**: Commercial invoice duty breakdown (`/v1/tariff/invoice`), batch CPSC/FDA/NHTSA recall screening (`/v1/recalls/check/batch`), multi-market duty comparison (MCP `import_duty`), and landed return cost (MCP `landed_return_cost`).
  3. **Receipts & Disputes**: Raw email receipt parsing (`parse_receipt`), merchant score, per-item recall check, dispute decision (`decide_dispute`), copyable statutory notice (`draft_statutory_notice`), and 1-click PDF export (`/v1/disputes/evidence-bundle.pdf`).
  4. **Checkout Checks**: Pre-checkout cart risk flags (`checkout_guardrail`), expected-cost offer ranking (`compare_offers`), EU/UK checkout disclosures (`checkout_disclosure`), and `ucp_actions`.
- **`scenarios/`** — 12 standalone end-to-end customer scenario scripts used to test live endpoints across both MCP and REST.

## Setup & Run Locally

1. Copy `.env.example` to `.env` and add your Pricemend API key:
   ```bash
   cp .env.example .env
   ```
2. Start the FastAPI backend:
   ```bash
   pip install -r requirements.txt
   uvicorn backend.main:app --reload --port 8000
   ```
3. Start the React/Vite frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
4. Open `http://localhost:5173/`.

## How It Was Tested (12 Live Customer Scenarios)

To verify real customer behavior against live Pricemend infrastructure (no mocked responses), I ran 12 standalone scenario scripts in `scenarios/` sequentially across both `/mcp` and `/v1/...`:

| # | Script | Channel | What Was Tested & Verified |
|---|--------|---------|----------------------------|
| 01 | `01_store_policy_explore.py` | MCP | `coverage`, `find_store` ("Costco"), `store_policy`, `return_deadline` (online member purchase → 30-day adjustment window, confirmed sources) |
| 02 | `02_hts_electronics_china_us.py` | MCP + REST | `search_hts_codes` → `lookup_hts_code` → `POST /v1/tariff/duty` (CN → US ocean freight, Section 301 breakdown) |
| 03 | `03_eu_uk_tariff_compare.py` | REST | `POST /v1/tariff/compare` for VN cotton hoodies (`6110.20.20.79`) across US, GB, DE, FR (16.5% general + 12.5% Sec 301) |
| 04 | `04_reseller_recall_batch.py` | REST | `POST /v1/recalls/check/batch` (4 SKUs) + `GET /v1/recalls/latest` — caught live CPSC recall `cpsc:25338` (`do_not_sell`) on Anker PowerCore A1263 |
| 05 | `05_commercial_invoice_duties.py` | REST | `POST /v1/tariff/invoice` multi-line China ocean invoice (`9405.21.80.10` LED lamp → 41.4% effective rate with Sec 301 List 3 `9903.88.03` + `9903.05.31`) |
| 06 | `06_bestbuy_receipt_recovery.py` | MCP | `parse_receipt` on a raw Best Buy order email + `merchant_score` + `check_recall` (matched `cpsc:25338`) |
| 07 | `07_uk_defective_statutory_notice.py` | MCP | `statutory_rights` (GB) + `draft_statutory_notice` for a defective UK espresso machine |
| 08 | `08_visa_chargeback_pdf_bundle.py` | MCP + REST | `decide_dispute` (Visa Reason Code 13.3 on `best_buy`) + `POST /v1/disputes/evidence-bundle.pdf` (generated verified 3.2 KB `%PDF` bundle) |
| 09 | `09_agentic_checkout_guardrail.py` | MCP | `checkout_guardrail` on mixed new / open-box / final-sale cart + `compare_offers` ranking Amazon, Best Buy, and Target by expected cost |
| 10 | `10_cross_border_eu_checkout.py` | MCP + REST | `checkout_disclosure` (DE), `landed_return_cost` (DE €145 order with BGB §§ 355–356 citations, 109.66% net margin impact), `GET /v1/tariff/markets` |
| 11 | `11_import_check_single_call.py` | MCP + REST | Combined duty + recall pre-flight via MCP `import_check` and `POST /v1/import/check` |
| 12 | `12_underwriting_and_ucp_probe.py` | MCP + REST | `match_transactions` (`AMZN MKTP US*2K9X1` → `amazon`, `BESTBUYCOM806944` → `best_buy`, `TARGET.COM *3918` → `target`), `underwriting_quote`, `ucp_actions`, `GET /v1/usage` |

To run any individual scenario yourself:
```bash
cd scenarios
python 04_reseller_recall_batch.py
```

## Notes & Observations from Live Integration

- **OpenAPI `hts_code` optionality**: `/v1/tariff/invoice` and `/v1/import/check` document `hts_code` as optional (auto-classified from description), but live requests without `hts_code` return `422` (`AI classification from a product description is not available`).
- **MCP error signaling**: Tool-level errors on `/mcp` return inside `content[0].text` as JSON `{"error": "..."}` without `isError: true`, requiring clients to inspect the text payload to detect failures.
- **Invoice unknown HTS error**: Passing an unrecognized HTS code (`7323.91.5000`) to `/v1/tariff/invoice` returns `"error": "'7323.91.5000'"` (raw `KeyError` string), while `/v1/import/check` returns `"No HTS line '...'"`.
- **`/v1/tariff/compare` `values` map**: `CompareIn.values` expects currency keys (`USD`, `GBP`, `EUR`) rather than destination country codes (`US`, `GB`, `DE`).

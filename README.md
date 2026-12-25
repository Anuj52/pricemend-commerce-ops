# Pricemend Commerce Ops Workbench

**Live Demo (Cloudflare Workers):** https://pricemend-commerce-ops.pricemend-guard.workers.dev

A full-stack commerce operations workbench built on top of **Pricemend's REST API (`/v1/...`)** and **30-tool Remote MCP Server (`/mcp`)**.

Built with **FastAPI** (local/Python) + **Cloudflare Workers** (`worker/index.ts`, edge production hosting with BYOK key support) + **React / Vite / TypeScript** using a hybrid architecture: read-only interactive workflows run over Pricemend's zero-quota Streamable HTTP MCP server, while batch, commercial invoice, and binary PDF endpoints run over REST.

## Screenshots (Live on Cloudflare Workers)

### 1. MCP Explorer (30 Live Tools + Request Trace Log)
![MCP Explorer](screenshots/01_mcp_explorer.png)

### 2. Imports & Recalls (US Invoice Duties, Multi-Market Compare & CPSC Recall Flags)
![Imports and Recalls](screenshots/02_imports_recalls.png)

### 3. Receipts & Disputes (Receipt Parsing, Merchant Score & UK Statutory Notice)
![Receipts and Disputes](screenshots/03_receipts_disputes.png)

### 4. Checkout Checks (Cart Guardrail, Offer Ranking, EU Disclosures & UCP)
![Checkout Checks](screenshots/04_checkout_checks.png)

## Architecture

```mermaid
flowchart LR
    UI["React + TypeScript Workbench\n(Vite :5173)"] -->|/api/*| API["FastAPI Backend\n(:8000)"]
    API -->|Streamable HTTP JSON-RPC 2.0\n0 REST Quota| MCP["Pricemend Remote MCP\nhttps://pricemend.com/mcp"]
    API -->|Bearer Auth\nBatch / Invoice / PDF| REST["Pricemend REST API\nhttps://pricemend.com/v1/..."]
    API --> Traces["In-Memory Request\n& Latency Trace Buffer"]
```

## Project Layout

```text
.
├── backend/
│   ├── pricemend_client.py   # Async httpx REST + Streamable HTTP MCP client + trace ring buffer
│   └── main.py               # FastAPI routes for all 4 workflows, live /api/traces & /api/usage
├── frontend/
│   └── src/
│       ├── api.ts            # Typed frontend API client
│       ├── App.tsx           # Topbar status, quota meter & view router
│       └── components/
│           ├── McpConsoleTab.tsx   # Live 30-tool MCP Explorer with schema-driven forms + trace log
│           ├── ShieldTab.tsx       # Imports & Recalls (invoice duties, multi-market compare, CPSC/FDA batch)
│           ├── RecoveryTab.tsx     # Receipts & Disputes (parse_receipt, recalls, statutory notice, PDF export)
│           └── AgentGuardTab.tsx   # Checkout Checks (cart guardrail, offer ranking, EU disclosures, UCP)
├── scenarios/                # 12 standalone end-to-end live verification scripts + sample PDF output
├── .env.example
├── requirements.txt
└── LICENSE
```

## Quickstart

1. **Configure API Key**
   ```bash
   cp .env.example .env
   # Add your PRICEMEND_API_KEY from https://pricemend.com
   ```

2. **Run FastAPI Backend**
   ```bash
   pip install -r requirements.txt
   uvicorn backend.main:app --reload --port 8000
   ```

3. **Run React + TypeScript Frontend**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

4. Open `http://localhost:5173/` (Swagger API docs at `http://127.0.0.1:8000/docs`).

## How It Was Tested (12 Live Customer Scenarios)

Every workflow was verified against live Pricemend endpoints (no mocked data) via 12 standalone scripts in `scenarios/`:

| # | Script | Channel | Verified Live Behavior |
|---|--------|---------|------------------------|
| 01 | `01_store_policy_explore.py` | MCP | `coverage`, `find_store` ("Costco"), `store_policy`, `return_deadline` (online member purchase → 30-day adjustment window with official Costco citations) |
| 02 | `02_hts_electronics_china_us.py` | MCP + REST | `search_hts_codes` → `lookup_hts_code` → `POST /v1/tariff/duty` (CN → US ocean freight with Section 301 breakdown) |
| 03 | `03_eu_uk_tariff_compare.py` | REST | `POST /v1/tariff/compare` for VN cotton hoodies (`6110.20.20.79`) across US, GB, DE, FR (16.5% general + 12.5% Sec 301) |
| 04 | `04_reseller_recall_batch.py` | REST | `POST /v1/recalls/check/batch` (4 SKUs) + `GET /v1/recalls/latest` — caught active CPSC recall `cpsc:25338` (`do_not_sell`) on Anker PowerCore A1263 |
| 05 | `05_commercial_invoice_duties.py` | REST | `POST /v1/tariff/invoice` multi-line CN ocean invoice (`9405.21.80.10` LED lamp → 41.4% effective rate with Sec 301 List 3 `9903.88.03` + `9903.05.31`) |
| 06 | `06_bestbuy_receipt_recovery.py` | MCP | `parse_receipt` on raw Best Buy order email + `merchant_score` (`best_buy`) + `check_recall` (`cpsc:25338`) |
| 07 | `07_uk_defective_statutory_notice.py` | MCP | `statutory_rights` (GB) + `draft_statutory_notice` (`reason: "faulty"`) for a UK defective appliance |
| 08 | `08_visa_chargeback_pdf_bundle.py` | MCP + REST | `decide_dispute` (Visa Reason Code `13.3` on `best_buy`) + `POST /v1/disputes/evidence-bundle.pdf` (verified 3.2 KB `%PDF` saved at `scenarios/sample_evidence_bundle.pdf`) |
| 09 | `09_agentic_checkout_guardrail.py` | MCP | `checkout_guardrail` on mixed new / open-box / final-sale cart + `compare_offers` ranking Amazon, Best Buy, and Target |
| 10 | `10_cross_border_eu_checkout.py` | MCP + REST | `checkout_disclosure` (DE), `landed_return_cost` (DE €145 order with BGB §§ 355–356 citations, 109.66% net margin impact), `GET /v1/tariff/markets` |
| 11 | `11_import_check_single_call.py` | MCP + REST | Combined duty + recall pre-flight via MCP `import_check` and `POST /v1/import/check` |
| 12 | `12_underwriting_and_ucp_probe.py` | MCP + REST | `match_transactions` (`AMZN MKTP US*2K9X1` → `amazon`, `BESTBUYCOM806944` → `best_buy`, `TARGET.COM *3918` → `target`), `underwriting_quote`, `ucp_actions`, `GET /v1/usage` |

Run any single scenario locally:
```bash
cd scenarios
python 04_reseller_recall_batch.py
```

## Integration Notes from Live Testing

- **OpenAPI `hts_code` optionality**: `/v1/tariff/invoice` and `/v1/import/check` document `hts_code` as optional (auto-classified from description), but live requests without `hts_code` currently return `422` (`AI classification from a product description is not available`).
- **`/v1/tariff/compare` `values` map**: `CompareIn.values` expects currency keys (`USD`, `GBP`, `EUR`) rather than destination country codes (`US`, `GB`, `DE`).
- **MCP tool error signaling**: Tool-level errors on `/mcp` return as JSON `{"error": "..."}` inside `content[0].text` without `isError: true`, so clients should parse the text payload to detect failures.
- **Invoice unknown HTS error**: Passing an unrecognized HTS code (`7323.91.5000`) to `/v1/tariff/invoice` returned `"error": "'7323.91.5000'"` (raw `KeyError` string), whereas `/v1/import/check` returns `"No HTS line '...'"`.
- **Canonical store IDs**: Always resolve retailer IDs via `find_store` or `match_transactions` (e.g., `best_buy`, not `bestbuy`).

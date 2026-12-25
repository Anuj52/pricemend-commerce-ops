"""Scenario 08: Merchant dispute ops deciding a Visa chargeback via MCP and generating a real PDF evidence bundle via REST."""
import json, random, time
from pathlib import Path
from _common import mcp, rest_pdf

def run():
    decision = mcp(
        "decide_dispute",
        {
            "purchase_date": "2026-12-02",
            "network": "visa",
            "reason_code": "13.3",
            "retailer_id": "best_buy",
            "amount": 649.99,
            "stage": "dispute",
            "refund_issued": False,
            "policy_shown_at_checkout": True,
            "proof_of_delivery": True,
        },
    )
    time.sleep(random.uniform(1.8, 3.1))
    pdf_path = Path(__file__).resolve().parent / "sample_evidence_bundle.pdf"
    pdf_res = rest_pdf(
        "/v1/disputes/evidence-bundle.pdf",
        {
            "retailer_id": "best_buy",
            "purchase_date": "2026-12-02",
            "delivery_date": "2026-12-05",
            "acted_on": "2026-12-20",
            "dispute_type": "not_as_described",
            "format": "visa_ce3",
            "amount": 649.99,
            "currency": "USD",
            "country": "US",
            "order_id": "BBY01-771204918",
            "case_id": "DISP-2026-8841",
            "tracking_number": "1Z999AA10123456784",
            "delivery_proof_note": "UPS signed delivery at buyer billing address; checkout return policy displayed.",
        },
        pdf_path,
    )
    out = {"scenario": "08_visa_chargeback_pdf_bundle", "decision": decision, "pdf": pdf_res}
    print(json.dumps(out, indent=2)[:1200])
    return out

if __name__ == "__main__":
    run()

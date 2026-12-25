"""Scenario 05: Freight forwarder submitting a 3-line commercial invoice (1 line without HTS for auto-classification) (REST)."""
import json
from _common import rest

def run():
    inv = rest(
        "POST",
        "/v1/tariff/invoice",
        body={
            "origin": "CN",
            "mode": "ocean",
            "claim_preference": False,
            "lines": [
                {"description": "Cast iron Dutch oven cookware 6qt", "hts_code": "7323.91.5000", "value": 4200, "quantity": 120},
                {"description": "Rechargeable LED aluminum desk lamp with USB-C", "hts_code": "9405.21.8010", "value": 3100, "quantity": 250},
                {"description": "6061 aluminum mountain bicycle frames", "hts_code": "8714.91.3000", "value": 9800, "quantity": 65},
            ],
        },
    )
    out = {"scenario": "05_commercial_invoice_duties", "invoice": inv}
    print(json.dumps(out, indent=2)[:1200])
    return out

if __name__ == "__main__":
    run()

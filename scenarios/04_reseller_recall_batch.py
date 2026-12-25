"""Scenario 04: Reseller screening a 4-SKU liquidation pallet for CPSC/FDA recalls + checking latest recalls (REST)."""
import json, random, time
from _common import rest

def run():
    batch = rest(
        "POST",
        "/v1/recalls/check/batch",
        body={
            "items": [
                {"title": "Anker PowerCore 10000 Power Bank", "brand": "Anker", "model": "A1263"},
                {"title": "Stanley Switchback 16oz Travel Mug", "brand": "Stanley"},
                {"title": "Dyson V15 Detect Cordless Vacuum", "brand": "Dyson", "model": "V15"},
                {"title": "Fisher-Price Snuga Infant Swing", "brand": "Fisher-Price"},
            ]
        },
    )
    time.sleep(random.uniform(1.4, 2.7))
    latest = rest("GET", "/v1/recalls/latest", params={"days": 30, "limit": 5})
    out = {"scenario": "04_reseller_recall_batch", "batch": batch, "latest_ok": latest["ok"], "latest_count": len((latest["data"] or {}).get("recalls", [])) if isinstance(latest["data"], dict) else 0}
    print(json.dumps(out, indent=2)[:1200])
    return out

if __name__ == "__main__":
    run()

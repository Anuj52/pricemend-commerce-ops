"""Scenario 10: US merchant expanding to Germany checking EU checkout_disclosure, landed_return_cost (MCP), and tariff markets (REST)."""
import json, random, time
from _common import mcp, rest

def run():
    disc = mcp("checkout_disclosure", {"country": "DE", "retailer_id": "amazon"})
    time.sleep(random.uniform(1.2, 2.4))
    ret_cost = mcp(
        "landed_return_cost",
        {
            "country": "DE",
            "item_price": 145.0,
            "outbound_shipping": 14.0,
            "return_carrier_cost": 19.5,
            "reason": "change_of_mind",
        },
    )
    time.sleep(random.uniform(1.0, 2.0))
    markets = rest("GET", "/v1/tariff/markets")
    out = {"scenario": "10_cross_border_eu_checkout", "disclosure_ok": disc["ok"], "return_cost": ret_cost, "markets_ok": markets["ok"]}
    print(json.dumps(out, indent=2)[:1200])
    return out

if __name__ == "__main__":
    run()

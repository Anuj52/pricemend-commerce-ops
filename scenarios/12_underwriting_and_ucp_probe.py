"""Scenario 12: Fintech / BNPL developer testing underwriting_quote, ucp_actions, match_transactions (MCP) + checking /v1/usage (REST)."""
import json, random, time
from _common import mcp, rest

def run():
    tx = mcp(
        "match_transactions",
        {
            "descriptors": ["AMZN MKTP US*2K9X1", "BESTBUYCOM806944", "TARGET.COM *3918"],
            "purchase_date": "2026-12-15",
            "country": "US",
        },
    )
    time.sleep(random.uniform(1.3, 2.3))
    uw = mcp("underwriting_quote", {"retailer_id": "best_buy", "item_price": 899.0, "category": "electronics"})
    time.sleep(random.uniform(1.1, 2.0))
    ucp = mcp("ucp_actions", {"retailer_id": "target", "country": "US"})
    time.sleep(random.uniform(0.9, 1.7))
    usage = rest("GET", "/v1/usage")
    out = {"scenario": "12_underwriting_and_ucp_probe", "match_tx": tx, "underwriting": uw, "ucp": ucp, "usage": usage}
    print(json.dumps(out, indent=2)[:1200])
    return out

if __name__ == "__main__":
    run()

"""Scenario 09: AI shopping agent evaluating a mixed cart via checkout_guardrail and ranking 3 retailers via compare_offers (MCP)."""
import json, random, time
from _common import mcp

def run():
    guard = mcp(
        "checkout_guardrail",
        {
            "retailer_id": "best_buy",
            "country": "US",
            "channel": "online",
            "member": False,
            "items": [
                {"description": "Sony FE 24-70mm f/2.8 GM II Lens", "price": 2098.0, "condition": "open_box", "category": "cameras"},
                {"description": "Clearance Trail Running Shoes Size 10", "price": 68.5, "condition": "final_sale", "final_sale": True},
                {"description": "Peak Design Carbon Travel Tripod", "price": 599.95, "condition": "new"},
            ],
        },
    )
    time.sleep(random.uniform(1.4, 2.6))
    offers = mcp(
        "compare_offers",
        {
            "offers": [
                {"retailer_id": "best_buy", "price": 599.95, "shipping": 0},
                {"retailer_id": "amazon", "price": 609.00, "shipping": 0},
                {"retailer_id": "target", "price": 604.99, "shipping": 5.99},
            ],
            "return_probability": 0.22,
        },
    )
    out = {"scenario": "09_agentic_checkout_guardrail", "guard": guard, "offers": offers}
    print(json.dumps(out, indent=2)[:1200])
    return out

if __name__ == "__main__":
    run()

"""Scenario 06: Customer pasting a real-looking Best Buy email receipt into MCP parse_receipt + merchant_score + check_recall."""
import json, random, time
from _common import mcp

RECEIPT = """From: BestBuyInfo@emailinfo.bestbuy.com
Subject: Thanks for your order #BBY01-806944219822
Order Date: 2026-12-10
Delivery Date: 2026-12-14

Items:
1x Anker PowerCore 10000mAh Power Bank Model A1263 - $29.99
1x Sony WH-1000XM5 Headphones (Open-Box Excellent) - $289.99
1x Apple AirTag 4-Pack - $79.99

Total: $431.97"""

def run():
    parsed = mcp("parse_receipt", {"text": RECEIPT, "member": False})
    time.sleep(random.uniform(1.3, 2.5))
    score = mcp("merchant_score", {"retailer_id": "best_buy"})
    time.sleep(random.uniform(1.1, 2.1))
    recall = mcp("check_recall", {"receipt_line": "Anker PowerCore 10000mAh Power Bank Model A1263", "retailer_id": "best_buy", "purchase_date": "2026-12-10"})
    out = {"scenario": "06_bestbuy_receipt_recovery", "parsed_ok": parsed["ok"], "score": score, "recall": recall}
    print(json.dumps(out, indent=2)[:1200])
    return out

if __name__ == "__main__":
    run()

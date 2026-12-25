"""Scenario 07: UK buyer with a faulty espresso machine checking GB statutory rights and drafting a CRA 2015 notice (MCP)."""
import json, random, time
from _common import mcp

def run():
    rights = mcp("statutory_rights", {"country": "GB"})
    time.sleep(random.uniform(1.6, 2.9))
    notice = mcp(
        "draft_statutory_notice",
        {
            "country": "GB",
            "reason": "defective",
            "merchant_name": "Currys",
            "order_number": "CUR-9928412",
            "order_date": "2026-11-28",
            "delivery_date": "2026-12-01",
            "item_description": "Sage Barista Express Espresso Machine",
            "price_paid": 549.00,
            "currency": "GBP",
            "defect": "Steam wand pressure drops to zero and boiler leaks underneath after two weeks of normal use.",
        },
    )
    out = {"scenario": "07_uk_defective_statutory_notice", "rights_ok": rights["ok"], "notice_ok": notice["ok"], "notice_preview": str(notice["data"])[:600]}
    print(json.dumps(out, indent=2)[:1200])
    return out

if __name__ == "__main__":
    run()

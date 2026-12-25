"""Scenario 01: Shopper exploring coverage, Costco store policy, and member laptop return deadline (MCP)."""
import json, random, time
from _common import mcp

def run():
    cov = mcp("coverage", {})
    time.sleep(random.uniform(1.2, 2.6))
    store = mcp("find_store", {"query": "Costco"})
    time.sleep(random.uniform(1.0, 2.2))
    pol = mcp("store_policy", {"store": "costco"})
    time.sleep(random.uniform(0.9, 1.8))
    dl = mcp("return_deadline", {"store": "costco", "purchased": "2026-12-05", "channel": "online", "member": True})
    out = {"scenario": "01_store_policy_explore", "coverage_ok": cov["ok"], "store": store, "policy_ok": pol["ok"], "deadline": dl}
    print(json.dumps(out, indent=2)[:1200])
    return out

if __name__ == "__main__":
    run()

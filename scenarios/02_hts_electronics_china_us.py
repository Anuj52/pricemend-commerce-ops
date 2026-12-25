"""Scenario 02: Importer looking up wireless earbuds HTS via MCP then calculating China->US ocean duty via REST."""
import json, random, time
from _common import mcp, rest

def run():
    hits = mcp("search_hts_codes", {"query": "wireless bluetooth earphones", "limit": 4})
    time.sleep(random.uniform(1.5, 3.0))
    hts = "8518.30.2000"
    if hits["ok"] and isinstance(hits["data"], dict):
        arr = hits["data"].get("results") or hits["data"].get("codes") or []
        if arr and isinstance(arr[0], dict) and arr[0].get("hts_code"):
            hts = arr[0]["hts_code"]
    detail = mcp("lookup_hts_code", {"hts_code": hts})
    time.sleep(random.uniform(1.3, 2.4))
    duty = rest("POST", "/v1/tariff/duty", body={"hts_code": hts, "origin": "CN", "destination": "US", "value": 8400, "mode": "ocean"})
    out = {"scenario": "02_hts_electronics_china_us", "hts_used": hts, "search_ok": hits["ok"], "detail_ok": detail["ok"], "duty": duty}
    print(json.dumps(out, indent=2)[:1200])
    return out

if __name__ == "__main__":
    run()

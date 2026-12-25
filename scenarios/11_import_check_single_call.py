"""Scenario 11: Importer running combined duty + recall pre-flight via MCP import_check and REST /v1/import/check."""
import json, random, time
from _common import mcp, rest

def run():
    mcp_res = mcp(
        "import_check",
        {
            "origin": "CN",
            "value": 3200,
            "hts_code": "8507.60.0020",
            "description": "Anker 10000mAh Portable Charger A1263",
        },
    )
    time.sleep(random.uniform(1.7, 3.0))
    rest_res = rest(
        "POST",
        "/v1/import/check",
        body={
            "origin": "CN",
            "value": 5100,
            "description": "Foldable lightweight infant baby stroller with aluminum frame",
            "brand": "UPPAbaby",
            "mode": "ocean",
        },
    )
    out = {"scenario": "11_import_check_single_call", "mcp_import_check": mcp_res, "rest_import_check": rest_res}
    print(json.dumps(out, indent=2)[:1200])
    return out

if __name__ == "__main__":
    run()

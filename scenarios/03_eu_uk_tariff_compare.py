"""Scenario 03: DTC apparel brand comparing Vietnam cotton hoodie duties across US, GB, DE, FR (REST)."""
import json
from _common import rest

def run():
    cmp_res = rest(
        "POST",
        "/v1/tariff/compare",
        body={
            "hts_code": "6110.20.2079",
            "origin": "VN",
            "destinations": ["US", "GB", "DE", "FR"],
            "values": {"USD": 12000, "GBP": 9500, "EUR": 11000},
        },
    )
    out = {"scenario": "03_eu_uk_tariff_compare", "compare": cmp_res}
    print(json.dumps(out, indent=2)[:1200])
    return out

if __name__ == "__main__":
    run()

"""Read the nationwide school directory using Data.go.kr's public download."""
import concurrent.futures
import hashlib
import json
import math
import subprocess
import sys
import urllib.parse

PORTAL = "https://www.data.go.kr"
DATASET = "15107736"
PAGE_SIZE = 500


def fetch(path, params):
    url = f"{PORTAL}{path}?{urllib.parse.urlencode(params, doseq=True)}"
    output = subprocess.check_output(
        ["curl", "-fsSL", "--max-time", "90", "-H", "X-Requested-With: XMLHttpRequest", url]
    )
    return json.loads(output)


def download():
    header = fetch("/download/columList.json", {"pk": DATASET, "ext": "CSV"})
    count = header["totalCount"]

    def page(number):
        params = {
            "publicDataPk": DATASET,
            "colNmList": header["tableVO"]["colNmList"],
            "totalCount": count,
            "svcTableNm": header["tableVO"]["svcTableNm"],
            "perPage": PAGE_SIZE,
            "page": number,
        }
        return fetch("/download/standard.json", params)

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        rows = [row for part in pool.map(page, range(1, math.ceil(count / PAGE_SIZE) + 1)) for row in part]
    if len(rows) != count:
        raise RuntimeError(f"Expected {count} source rows, got {len(rows)}")
    schools = {}
    for row in rows:
        name = row["SCHL_NM"].strip()
        if not name or row["UNIV_SE_NM"] == "대학원":
            continue
        region, campus = row["CTPV_NM"].strip(), row["MAINBRANCH_NM"].strip()
        identifier = hashlib.sha256(f"{name}|{region}|{campus}".encode()).hexdigest()[:24]
        raw_url = row["HMPG_ADDR"].strip()
        url = raw_url if "://" in raw_url else f"https://{raw_url}"
        parts = urllib.parse.urlsplit(url)
        record = dict(id=identifier, name=name, region=region, campus=campus,
                      school_type=row["SCHL_SE_NM"].strip(), source_date=row["CRTR_YMD"],
                      homepage=url if parts.scheme == "https" and parts.hostname and "." in parts.hostname else None)
        if identifier not in schools or record["source_date"] > schools[identifier]["source_date"]:
            schools[identifier] = record
    if len(schools) < 300:
        raise RuntimeError(f"Unexpected school count: {len(schools)}")
    return sorted(schools.values(), key=lambda row: (row["name"], row["region"], row["campus"]))


if __name__ == "__main__":
    with open(sys.argv[1], "w", encoding="utf-8") as output:
        json.dump(download(), output, ensure_ascii=False)

"""Extend the public country totals without double-counting overlapping Stats4U reports."""

import json
import sys
from collections import Counter
from datetime import date
from pathlib import Path
from urllib.request import urlopen


def report(counter, days):
    if not counter.isdecimal() or not 1 <= days <= 400:
        raise ValueError("Counter or requested history outside Stats4U's range")
    url = f"https://www.stats4u.net/live/{counter}/stats.json?days={days}"
    with urlopen(url, timeout=30) as response:
        data = json.load(response)
    start, end = date.fromisoformat(data["from"]), date.fromisoformat(data["to"])
    if str(data["counter"]) != counter or (end - start).days != days:
        raise ValueError("Unexpected counter or report dates")

    # The country breakdown counts daily visitors, despite its 'hits' field name.
    total = data["totals"]["unique"]
    countries = {row["country_code"]: row["hits"] for row in data["countries"] if row["country_code"]}
    daily = {row["date"]: row["unique"] for row in data["daily"]}
    if any(type(n) is not int or n < 0 for n in [total, *countries.values()]):
        raise ValueError("Invalid visitor count")
    if sum(countries.values()) > total or sum(daily.values()) != total:
        raise ValueError("Inconsistent visitor totals")
    return {"from": data["from"], "total": total, "countries": countries}, end, daily


def update(config, previous):
    counter = config["counter"]
    # days=1 includes yesterday and the unfinished current day. Replace this
    # overlap in full on the next run, even if one or more runs were missed.
    recent, today, _ = report(counter, 1)
    if previous.get("counter") != counter:
        previous = {"total": 0, "countries": {}, "recent": {
            "from": config["since"], "total": 0, "countries": {}
        }}
    overlap = previous["recent"]
    days = max(1, (today - date.fromisoformat(overlap["from"])).days)
    period = recent
    if days > 1:
        period, end, daily = report(counter, days)
        # Reject a day rollover or differently cached responses before publishing.
        if end != today or sum(n for day, n in daily.items() if day >= recent["from"]) != recent["total"]:
            raise ValueError("Reports changed during retrieval. Keep the previous snapshot.")
    total = previous["total"] - overlap["total"] + period["total"]
    countries = Counter(previous["countries"])
    countries.subtract(overlap["countries"])
    countries.update(period["countries"])
    if total < previous["total"] or any(countries[k] < v for k, v in previous["countries"].items()):
        raise ValueError("Report would reduce accumulated counts")
    return {"counter": counter, "total": total, "countries": countries, "recent": recent}


if __name__ == "__main__":
    path = Path(sys.argv[1])
    config = json.loads(Path("_data/visitors.json").read_text())
    old = json.loads(path.read_text()) if path.exists() else {}
    path.write_text(json.dumps(update(config, old), sort_keys=True, indent=2) + "\n")

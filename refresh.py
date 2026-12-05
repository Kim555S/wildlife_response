"""Refresh the local dashboard snapshot with Python 3.8+."""
from datetime import datetime, timezone
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from time import sleep
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
PORTAL = "https://data.cityofnewyork.us"
METADATA = PORTAL + "/api/views/fuhs-xmg2.json"
RECORD_LIMIT = 1000
QUERY = urlencode({
    "$order": "date_and_time_of_initial DESC NULLS LAST,:id DESC",
    "$limit": RECORD_LIMIT,
})
RECORDS = PORTAL + "/resource/fuhs-xmg2.json?" + QUERY


def fetch(url):
    request = Request(url, headers={"Accept": "application/json"})
    for attempt in range(4):
        try:
            with urlopen(request, timeout=45) as response:
                return json.load(response)
        except HTTPError as error:
            if error.code not in {429, 500, 502, 503, 504} or attempt == 3:
                raise
            reason = f"HTTP {error.code}"
            error.close()
        except (URLError, TimeoutError) as error:
            if attempt == 3:
                raise
            reason = str(error)
        delay = 5 * 2 ** attempt
        print(f"NYC Open Data request failed ({reason}). Retrying in {delay}s.", flush=True)
        sleep(delay)

def write_snapshot(metadata, rows):
    if not isinstance(rows, list) or len(rows) != RECORD_LIMIT:
        raise ValueError("Expected 1,000 NYC records; retaining the previous snapshot.")
    if not all(isinstance(row, dict) and row.get("date_and_time_of_initial") for row in rows):
        raise ValueError("One or more records lack an initial call date.")
    dates = [row["date_and_time_of_initial"] for row in rows]
    if dates != sorted(dates, reverse=True):
        raise ValueError("NYC returned records out of order.")
    updated = datetime.fromtimestamp(metadata["rowsUpdatedAt"], tz=timezone.utc)
    data = {"updated": updated.isoformat(), "rows": rows}
    destination = ROOT / "data.js"
    content = "window.DATA=" + json.dumps(data, ensure_ascii=True, separators=(",", ":")) + ";\n"
    if destination.exists() and destination.read_text(encoding="utf-8") == content:
        return
    with NamedTemporaryFile(dir=ROOT, mode="w", encoding="utf-8", delete=False) as temporary:
        temporary_path = Path(temporary.name)
        try:
            temporary.write(content)
            temporary.flush()
            temporary_path.chmod(0o644)
        except BaseException:
            temporary_path.unlink()
            raise
    temporary_path.replace(destination)


def main():
    before = fetch(METADATA)["rowsUpdatedAt"]
    rows = fetch(RECORDS)
    metadata = fetch(METADATA)
    if before != metadata["rowsUpdatedAt"]:
        raise RuntimeError("NYC updated the source during retrieval. Retry the refresh.")
    write_snapshot(metadata, rows)
    # The dashboard classifies Domestic-only records by species on every load.
    # List the source descriptions at refresh time so new names can be reviewed.
    domestic_species = sorted({
        (row.get("species_description") or "").strip() or "(missing species)"
        for row in rows if (row.get("animal_class") or "").strip() == "Domestic"
    })
    if domestic_species:
        print("Review Domestic-only species against dashboard.js:", ", ".join(domestic_species))


if __name__ == "__main__":
    main()

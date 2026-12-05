"""Package only browser assets, with stable names until their contents change."""
import argparse
from hashlib import sha256
from pathlib import Path
import shutil


ROOT = Path(__file__).resolve().parent
SCRIPTS = ("data.js", "geo.js", "map.js", "dashboard.js")
STYLES = ("dashboard.css", "map.css")


def write_versioned(output, filename, contents):
    path = Path(filename)
    digest = sha256(contents).hexdigest()[:16]
    versioned = f"{path.stem}.{digest}{path.suffix}"
    (output / versioned).write_bytes(contents)
    return versioned


def build(output):
    output.mkdir(parents=True, exist_ok=False)
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    font = write_versioned(output, "Jura.ttf", (ROOT / "Jura.ttf").read_bytes())

    for filename in STYLES:
        css = (ROOT / filename).read_text(encoding="utf-8")
        css = css.replace("url('Jura.ttf')", f"url('{font}')")
        versioned = write_versioned(output, filename, css.encode("utf-8"))
        html = html.replace(f'href="{filename}"', f'href="{versioned}"')

    for filename in SCRIPTS:
        versioned = write_versioned(output, filename, (ROOT / filename).read_bytes())
        html = html.replace(f'<script src="{filename}"', f'<script defer src="{versioned}"')

    (output / "index.html").write_text(html, encoding="utf-8")
    shutil.copyfile(ROOT / "Jura-LICENSE.txt", output / "Jura-LICENSE.txt")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="New folder to write")
    build(parser.parse_args().output)

"""Writes `_/catalogue.json` for a registry directory, as the first-party
registry assembles it ("Catalogue" in its README) from the index files and the
publish records. Run by build-fixtures.sh."""

import json
import pathlib
import sys

reg = pathlib.Path(sys.argv[1])


def order(version):
    """Semver's order, as far as the fixtures' versions need it."""
    core, _, pre = version.partition("-")
    return pre == "", [int(n) for n in core.split(".")], pre


packages = []
for path in sorted(reg.glob("[a-z]*/[a-z]*")):
    name = f"{path.parent.name}/{path.name}"
    lines = []
    for text in path.read_text().splitlines():
        try:
            lines.append(json.loads(text))
        except ValueError:
            continue
    if all(line.get("withdrawn") for line in lines):
        continue
    live = [line["version"] for line in lines if not line["yanked"] and not line.get("withdrawn")]
    entry = {
        "name": name,
        "latest": max(live, key=order) if live else None,
        "versions": len(lines),
        "yanked": sum(line["yanked"] for line in lines),
        "withdrawn": sum("withdrawn" in line for line in lines),
        "allYanked": not live,
    }
    meta = reg / "_/meta" / name
    record = json.loads(meta.read_text())["versions"].get(entry["latest"]) if meta.exists() else None
    if record:
        entry["published"] = {"at": record["at"]}
        if record["approximate"]:
            entry["published"]["approximate"] = True
        if record["by"]:
            entry["published"]["by"] = record["by"]
        entry |= {key: record[key] for key in ("description", "license", "repository") if key in record}
    packages.append(entry)

packages.sort(key=lambda entry: entry["name"])
document = {"version": 1, "generated": 1_797_100_000_000, "count": len(packages), "next": None, "packages": packages}
(reg / "_/catalogue.json").write_text(json.dumps(document, separators=(",", ":")))

#!/usr/bin/env bash
# Builds the fake registry's fixtures with the real toolchain, so the UI's
# archive parsing, checksums and index reading agree with `bynk` byte for byte.
# Run it only to change a fixture, and commit the result: the signing key is
# thrown away, so every signature changes with it.
#
#   BYNK=$(command -v bynk) tests/fake-registry/build-fixtures.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bynk="${BYNK:-bynk}"
out="$here/fixtures"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
reg="$work/reg"

"$bynk" registry init --id fake --key-out "$work/root.key" "$reg" >/dev/null
# As the first-party registry does: a delegate signs the lines, and `dl` and
# `api` are under `/_/`.
"$bynk" registry delegate --key "$work/root.key" --delegate-out "$work/line.key" "$reg" >/dev/null
python3 - "$reg/config.json" <<'PY'
import json, sys
path = sys.argv[1]
config = json.load(open(path)) | {"dl": "_/dl", "api": "_/api"}
open(path, "w").write(json.dumps(config, indent=2) + "\n")
PY

package() { # package <name> <version> [extra [package] lines]: starts $work/pkg
  rm -rf "$work/pkg"
  mkdir -p "$work/pkg/src"
  printf '[package]\nname = "%s"\nversion = "%s"\n%s\n' "$1" "$2" "${3:-}" >"$work/pkg/bynk.toml"
  printf 'commons %s\n\nfn double(n: Int) -> Int {\n\tn * 2\n}\n' "${1#*/}" >"$work/pkg/src/${1#*/}.bynk"
}
add() { "$bynk" registry add --key "$work/line.key" "$reg" "$work/pkg" >/dev/null; }

# globex/rounding: one plain version, which acme/money depends on.
package globex/rounding 0.3.1 'description = "Rounding rules"'
printf '# Rounding\n\nHalf to even, and nothing else.\n' >"$work/pkg/README.md"
add

# acme/money: several versions, one yanked, one pre-release; everything set.
about='description = "Money and currency commons"
license = "MIT OR Apache-2.0"
repository = "https://github.com/acme/money"
toolchain = "0.940.0"'
for version in 1.0.0 1.1.0 1.2.0 2.0.0-beta.1; do
  package acme/money "$version" "$about

[dependencies]
rounding = { package = \"globex/rounding\", version = \"^0.3\" }"
  mkdir -p "$work/pkg/docs"
  cp "$here/readmes/money.md" "$work/pkg/README.md"
  printf '\nThis is version %s.\n' "$version" >>"$work/pkg/README.md"
  printf '# Guide\n' >"$work/pkg/docs/guide.md"
  # An 8 by 8 grey PNG.
  python3 - "$work/pkg/docs/logo.png" <<'PY'
import struct, sys, zlib
chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
rows = b"".join(b"\0" + b"\x80" * 8 for _ in range(8))
open(sys.argv[1], "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 8, 8, 8, 0, 0, 0, 0))
                              + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))
PY
  add
done
"$bynk" registry yank "$reg" acme/money 1.1.0 >/dev/null

# acme/tokens: an npm requirement, experimental features, and no README.
package acme/tokens 1.0.0 'description = "Signed tokens"

[unstable]
allow = ["bynk.crypto", "bynk.actor.ApiKey"]'
cat >"$work/pkg/src/tokens.bynk" <<'BYNK'
adapter tokens {
	binding "./tokens.binding.ts" requires { "jose": "^5" }

	exports capability {
		Tokens,
	}

	capability Tokens {
		fn verify(token: String) -> Effect[Bool]
	}

	provides Tokens = JoseTokens
}
BYNK
cat >"$work/pkg/src/tokens.binding.ts" <<'TS'
export class JoseTokens {
  async verify(_token: string): Promise<boolean> {
    return false;
  }
}
TS
add

# acme/retired: every version yanked.
package acme/retired 1.0.0
printf '# Retired\n' >"$work/pkg/README.md"
add
"$bynk" registry yank "$reg" acme/retired 1.0.0 >/dev/null

# mallory/widget: hostile text wherever a publisher or a reason can put it. Its
# newest version is withdrawn.
package mallory/widget 1.0.0 'description = "<img src=x onerror=alert(1)>"
license = "<b>free</b>"
repository = "javascript:alert(1)"

[unstable]
allow = ["<img src=x onerror=alert(1)>", "bynk.<b>html</b>", "your bank details"]'
cp "$here/readmes/hostile.md" "$work/pkg/README.md"
add
package mallory/widget 1.0.1
add
"$bynk" registry withdraw --reason '<script>alert(1)</script> confirmed malware' "$reg" mallory/widget 1.0.1 >/dev/null

# broken/lines: a good line, one that isn't JSON, and one whose `withdrawn` is a
# codec's tagged form, which the protocol says is refused, never read as absent.
package broken/lines 1.0.0
add
python3 - "$reg/broken/lines" <<'PY'
import json, sys
path = sys.argv[1]
line = json.loads(open(path).read())
tagged = line | {"version": "1.0.2", "withdrawn": {"kind": "Some", "value": "malware"}}
open(path, "a").write('{"name": "broken/lines", "version": \n' + json.dumps(tagged, separators=(",", ":")) + "\n")
PY

# broken/archive: the stored archive isn't the tree the line names.
package broken/archive 1.0.0
printf '# Original\n' >"$work/pkg/README.md"
add
python3 - "$reg" <<'PY'
import base64, json, pathlib, sys
reg = pathlib.Path(sys.argv[1])
line = json.loads((reg / "broken/archive").read_text())
stored = reg / "_/dl/sha256" / base64.b64decode(line["checksum"].removeprefix("sha256-")).hex()
stored.write_bytes(stored.read_bytes().replace(b"# Original", b"# Tampered"))
PY

# The publish records the first-party registry keeps beside the lines. Nothing in
# `bynk registry` writes them, so they are written here in the service's shape.
python3 - "$reg" <<'PY'
import json, pathlib, sys
reg = pathlib.Path(sys.argv[1])
def record(at, by=None, approximate=False, yanked=None, withdrawn=None, about={}):
    return {"at": at, "approximate": approximate, "by": by, "yankedAt": yanked, "withdrawnAt": withdrawn} | about
day = 86_400_000
start = 1_796_000_000_000
# What the manifests above say, as far as the service keeps it: not a repository
# that isn't an `https` URL, and nothing of a withdrawn version.
money = {"description": "Money and currency commons", "license": "MIT OR Apache-2.0", "repository": "https://github.com/acme/money"}
widget = {"description": "<img src=x onerror=alert(1)>", "license": "<b>free</b>"}
records = {
    "acme/money": {
        "1.0.0": record(start, approximate=True, about=money),
        "1.1.0": record(start + 3 * day, {"kind": "member", "org": "acme"}, yanked=start + 4 * day, about=money),
        "1.2.0": record(start + 9 * day, {"kind": "trusted", "repository": "acme/money"}, about=money),
        "2.0.0-beta.1": record(start + 12 * day, {"kind": "operator"}, about=money),
    },
    "mallory/widget": {
        "1.0.0": record(start, {"kind": "trusted", "repository": "<i>mallory</i>/widget"}, about=widget),
        "1.0.1": record(start + day, {"kind": "member", "org": "mallory"}, yanked=start + 2 * day, withdrawn=start + 2 * day),
    },
}
for name, versions in records.items():
    path = reg / "_/meta" / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"v": 1, "versions": versions}, separators=(",", ":")))
PY

python3 "$here/build-catalogue.py" "$reg"

rm -rf "$out"
mv "$reg" "$out"
echo "wrote $out"

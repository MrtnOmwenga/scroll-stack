#!/usr/bin/env bash
# Put the release signing key back on a new or rebuilt machine, from Infisical (project scroll-stack, env prod).
# Without this key, a new APK can't install over the app on the phone (it would have to be uninstalled first).
#   infisical login --save-as personal   # once, with the personal account that owns the project
#   scripts/restore-signing-key.sh
# Writes ~/.config/scroll-stack/release.keystore and the SCROLLSTACK_* lines in ~/.gradle/gradle.properties.
# Nothing is printed.
set -euo pipefail
PROJECT=4c3afc5f-a516-452c-9575-5db77dfffffc
umask 077
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
infisical sm export --profile personal --silent --projectId "$PROJECT" --env prod --format json >"$tmp"

mkdir -p ~/.config/scroll-stack ~/.gradle
store=~/.config/scroll-stack/release.keystore
[[ -e $store ]] && { echo "$store already exists: move it away first if you mean to replace it."; exit 1; }
python3 - "$tmp" "$store" <<'PY'
import base64, json, os, sys
d = {x["key"]: x["value"] for x in json.load(open(sys.argv[1]))}
open(sys.argv[2], "wb").write(base64.b64decode(d["SCROLLSTACK_KEYSTORE_BASE64"]))
props = os.path.expanduser("~/.gradle/gradle.properties")
keep = [l for l in open(props)] if os.path.exists(props) else []
keep = [l for l in keep if not l.startswith("SCROLLSTACK_")]
keep += [f"SCROLLSTACK_STORE_FILE={sys.argv[2]}\n"] + [f"{k}={d[k]}\n" for k in ("SCROLLSTACK_STORE_PASSWORD", "SCROLLSTACK_KEY_ALIAS", "SCROLLSTACK_KEY_PASSWORD")]
open(props, "w").writelines(keep)
os.chmod(props, 0o600)
PY
echo "Restored the signing key to $store and its settings to ~/.gradle/gradle.properties."

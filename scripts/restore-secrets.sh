#!/usr/bin/env bash
# Rebuild this project's secret files on a new or rebuilt machine, from Infisical (project scroll-stack, env prod).
# Infisical is the backup and the source of truth; the server reads the local files, so it never depends on
# Infisical being reachable. After changing a secret in Infisical, run this with --overwrite.
#   infisical login --save-as personal   # once, with the personal account that owns the project
#   scripts/restore-secrets.sh [--overwrite]
# Writes .env, app/.env.local, firebase-service-account.json, app/google-services.json, learner.txt,
# the release keystore (~/.config/scroll-stack/release.keystore) and its SCROLLSTACK_* lines in
# ~/.gradle/gradle.properties. Existing files are left alone unless --overwrite. Nothing secret is printed.
# Claude isn't here: the server signs in with `ant auth login` (a renewing sign-in, not a stored key).
set -euo pipefail
cd "$(dirname "$0")/.."
PROJECT=4c3afc5f-a516-452c-9575-5db77dfffffc
umask 077
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
infisical sm export --profile personal --silent --projectId "$PROJECT" --env prod --format json >"$tmp"
python3 - "$tmp" "${1:-}" <<'PY'
import base64, json, os, sys
d = {x["key"]: x["value"] for x in json.load(open(sys.argv[1]))}
overwrite = sys.argv[2] == "--overwrite"
home = os.path.expanduser

def write(path, data: bytes):
    if os.path.exists(path) and not overwrite:
        print(f"kept    {path} (exists; --overwrite to replace)")
        return
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)
    os.chmod(path, 0o600)
    print(f"wrote   {path}")

env = lambda keys: "".join(f"{k}={d[k]}\n" for k in keys).encode()
write(".env", env(["DATABASE_URL", "PORT", "HOST", "ELEVENLABS_API_KEY"]))
write("app/.env.local", env(["EXPO_PUBLIC_SERVER_URL", "RELEASE_REPO"]))
write("firebase-service-account.json", base64.b64decode(d["FIREBASE_SERVICE_ACCOUNT_BASE64"]))
write("app/google-services.json", base64.b64decode(d["GOOGLE_SERVICES_JSON_BASE64"]))
write("learner.txt", base64.b64decode(d["LEARNER_TXT_BASE64"]))

store = home("~/.config/scroll-stack/release.keystore")
write(store, base64.b64decode(d["SCROLLSTACK_KEYSTORE_BASE64"]))
props = home("~/.gradle/gradle.properties")
lines = open(props).readlines() if os.path.exists(props) else []
if any(l.startswith("SCROLLSTACK_") for l in lines) and not overwrite:
    print(f"kept    signing settings in {props}")
else:
    lines = [l for l in lines if not l.startswith("SCROLLSTACK_")]
    lines += [f"SCROLLSTACK_STORE_FILE={store}\n"] + [f"{k}={d[k]}\n" for k in ("SCROLLSTACK_STORE_PASSWORD", "SCROLLSTACK_KEY_ALIAS", "SCROLLSTACK_KEY_PASSWORD")]
    os.makedirs(os.path.dirname(props), exist_ok=True)
    open(props, "w").writelines(lines)
    os.chmod(props, 0o600)
    print(f"wrote   signing settings in {props}")
PY

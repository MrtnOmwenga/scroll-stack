#!/usr/bin/env bash
# Publish an over-the-air update: the app's JavaScript and assets, served to phones by server/src/routes/updates.ts.
# The phone downloads it on the next launch and runs it from the launch after (or right away from the banner).
# Native changes (a new native library, app.json plugins, icons) change the runtime version: those need
# scripts/release-apk.sh instead, and this script refuses to publish an update no installed APK could run.
set -euo pipefail
cd "$(dirname "$0")/../app"

runtime=$(npx expo-updates runtimeversion:resolve --platform android | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>console.log(JSON.parse(s).runtimeVersion))')
released=$(node -e 'try{console.log(require("../media/releases/latest.json").runtimeVersion)}catch{console.log("")}')
if [[ "$runtime" != "$released" && "${1:-}" != "--force" ]]; then
  echo "Native code changed since the last APK (runtime $runtime, APK has ${released:-none})."
  echo "Run scripts/release-apk.sh instead, or pass --force to publish for a runtime no APK has yet."
  exit 1
fi

stamp=$(date -u +%Y%m%dT%H%M%SZ)
out="../media/updates/$runtime/$stamp"
npx expo export --platform android --output-dir "$out" >/dev/null
# what Constants.expoConfig returns while the update runs
npx expo config --type public --json >"$out/expoConfig.json"
echo "Published update $stamp for runtime $runtime"

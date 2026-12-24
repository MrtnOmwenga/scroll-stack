#!/usr/bin/env bash
# Over-the-air update for the German app (app-de/): JavaScript and assets only, served from media/updates-de/ by
# server/src/routes/updates.ts (?app=de). Native changes need scripts/release-apk-de.sh instead.
set -euo pipefail
cd "$(dirname "$0")/../app-de"
media="$(git rev-parse --path-format=absolute --git-common-dir)/../media"

runtime=$(npx expo-updates runtimeversion:resolve --platform android | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>console.log(JSON.parse(s).runtimeVersion))')
released=$(node -e "try{console.log(require('$media/releases-de/latest.json').runtimeVersion)}catch{console.log('')}")
if [[ "$runtime" != "$released" && "${1:-}" != "--force" ]]; then
  echo "Native code changed since the last APK (runtime $runtime, APK has ${released:-none})."
  echo "Run scripts/release-apk-de.sh instead, or pass --force."
  exit 1
fi

stamp=$(date -u +%Y%m%dT%H%M%SZ)
out="$media/updates-de/$runtime/$stamp"
npx expo export --platform android --output-dir "$out" >/dev/null
npx expo config --type public --json >"$out/expoConfig.json"
echo "Published Deutsch update $stamp for runtime $runtime"

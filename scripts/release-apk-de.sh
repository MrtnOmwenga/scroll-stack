#!/usr/bin/env bash
# Build a signed release APK of the German app (app-de/) and publish it to media/releases-de/ (listed on /apk-de).
# Same idea as scripts/release-apk.sh, kept separate so the two apps never touch each other's releases:
#   scripts/release-apk-de.sh feature|fix|major
# Signed with the same release key as Scroll Stack (app-de/plugins/withReleaseSigning.js, ~/.gradle/gradle.properties).
# No CHANGELOG or tags yet: this is a personal pilot. The version is committed so the APK matches a commit.
set -euo pipefail
cd "$(dirname "$0")/../app-de"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-25-openjdk}"

bump="${1:-}"
[[ "$bump" =~ ^(feature|fix|major)$ ]] || { echo "Usage: scripts/release-apk-de.sh feature|fix|major"; exit 1; }
git diff --quiet HEAD -- . || { echo "app-de/ has uncommitted changes: commit them first."; exit 1; }

read -r version code < <(BUMP="$bump" node -e '
  const fs = require("fs");
  const j = JSON.parse(fs.readFileSync("app.json", "utf8"));
  let [ma, mi, pa] = j.expo.version.split(".").map(Number);
  if (process.env.BUMP === "major") [ma, mi, pa] = [ma + 1, 0, 0];
  else if (process.env.BUMP === "feature") [mi, pa] = [mi + 1, 0];
  else pa += 1;
  j.expo.version = `${ma}.${mi}.${pa}`;
  j.expo.android.versionCode = (j.expo.android.versionCode ?? 0) + 1;
  fs.writeFileSync("app.json", JSON.stringify(j, null, 2) + "\n");
  const p = JSON.parse(fs.readFileSync("package.json", "utf8"));
  p.version = j.expo.version;
  fs.writeFileSync("package.json", JSON.stringify(p, null, 2) + "\n");
  console.log(j.expo.version, j.expo.android.versionCode);
')
git commit -q -m "Deutsch app $version" -- app.json package.json
commit=$(git rev-parse --short HEAD)
echo "Building Deutsch $version (build $code) from $commit"
runtime=$(npx expo-updates runtimeversion:resolve --platform android | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>console.log(JSON.parse(s).runtimeVersion))')

npx expo prebuild --platform android --no-install --clean >/dev/null
(cd android && ./gradlew assembleRelease -q)
apk=android/app/build/outputs/apk/release/app-release.apk

signer=$("$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)/apksigner" verify --print-certs "$apk" | grep -m1 "certificate DN")
[[ "$signer" == *"CN=Scroll Stack"* ]] || { echo "APK is not signed with the release key: $signer"; exit 1; }

# media/ lives in the main checkout (the running server serves it), also when building from a worktree
media="$(git rev-parse --path-format=absolute --git-common-dir)/../media"
mkdir -p "$media/releases-de"
cp "$apk" "$media/releases-de/deutsch-$code.apk"
printf '{"version": "%s", "versionCode": %s, "runtimeVersion": "%s", "commit": "%s"}\n' "$version" "$code" "$runtime" "$commit" >"$media/releases-de/latest.json"
echo "Released Deutsch $version as deutsch-$code.apk (runtime $runtime): open /apk-de on the phone"

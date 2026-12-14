#!/usr/bin/env bash
# Build a signed release APK and publish it to media/releases/ (listed on /apk, where Obtainium picks it up).
# Needed only when native code changes; everything else ships with scripts/publish-update.sh.
# Signing uses the Scroll Stack key (app/plugins/withReleaseSigning.js reads it from ~/.gradle/gradle.properties).
set -euo pipefail
cd "$(dirname "$0")/../app"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-25-openjdk}"

# the release records the commit it was built from, so build only committed code
git diff --quiet HEAD -- . || { echo "app/ has uncommitted changes: commit them first."; exit 1; }
commit=$(git rev-parse --short HEAD)

# every APK needs a higher versionCode to install over the last one
code=$(node -e '
  const fs = require("fs");
  const j = JSON.parse(fs.readFileSync("app.json", "utf8"));
  j.expo.android.versionCode = (j.expo.android.versionCode ?? 0) + 1;
  fs.writeFileSync("app.json", JSON.stringify(j, null, 2) + "\n");
  console.log(j.expo.android.versionCode);
')
runtime=$(npx expo-updates runtimeversion:resolve --platform android | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>console.log(JSON.parse(s).runtimeVersion))')

npx expo prebuild --platform android --no-install --clean >/dev/null
(cd android && ./gradlew assembleRelease -q)
apk=android/app/build/outputs/apk/release/app-release.apk

# refuse to publish an APK signed with anything but the release key (a debug-signed one can't update the app)
signer=$("$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)/apksigner" verify --print-certs "$apk" | grep -m1 "certificate DN")
[[ "$signer" == *"CN=Scroll Stack"* ]] || { echo "APK is not signed with the release key: $signer"; exit 1; }

mkdir -p ../media/releases
cp "$apk" "../media/releases/scroll-stack-$code.apk"
cp "$apk" ../media/scroll-stack.apk
printf '{"versionCode": %s, "runtimeVersion": "%s", "commit": "%s"}\n' "$code" "$runtime" "$commit" >../media/releases/latest.json
echo "Released scroll-stack-$code.apk (runtime $runtime)"
echo "Commit the new versionCode in app/app.json."

# optional copy on GitHub; the APK is already published locally, so a failure here isn't fatal
if grep -qs '^RELEASE_REPO=.' .env.local; then
  ../scripts/github-release.sh || echo "GitHub upload failed: retry with scripts/github-release.sh"
fi

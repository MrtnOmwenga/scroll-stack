#!/usr/bin/env bash
# Build a signed release APK and publish it to media/releases/ (listed on /apk, where Obtainium picks it up).
# Needed only when native code changes; everything else ships with scripts/publish-update.sh.
#   scripts/release-apk.sh feature|fix|major
# Versions follow semantic versioning: feature -> 1.1.0 to 1.2.0, fix -> 1.1.0 to 1.1.1, major -> 2.0.0
# (only for a change old apps can't work with). Over-the-air updates keep the APK's version.
# The "Unreleased" notes in CHANGELOG.md become this version's entry; the release is committed and tagged vX.Y.Z.
# Signing uses the Scroll Stack key (app/plugins/withReleaseSigning.js reads it from ~/.gradle/gradle.properties).
set -euo pipefail
cd "$(dirname "$0")/../app"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-25-openjdk}"

bump="${1:-}"
[[ "$bump" =~ ^(feature|fix|major)$ ]] || { echo "Usage: scripts/release-apk.sh feature|fix|major"; exit 1; }
# the release records the commit it was built from, so build only committed code
git diff --quiet HEAD -- . ../CHANGELOG.md || { echo "app/ or CHANGELOG.md has uncommitted changes: commit them first."; exit 1; }
grep -q '^## Unreleased' ../CHANGELOG.md || { echo "CHANGELOG.md has no '## Unreleased' section to release."; exit 1; }

# new version name (semver) and versionCode (every APK needs a higher one to install over the last)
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
sed -i "s/^## Unreleased/## $version ($(date +%F))/" ../CHANGELOG.md
git commit -q -m "Release $version" -- app.json package.json ../CHANGELOG.md
commit=$(git rev-parse --short HEAD)
echo "Building $version (build $code) from $commit"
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
printf '{"version": "%s", "versionCode": %s, "runtimeVersion": "%s", "commit": "%s"}\n' "$version" "$code" "$runtime" "$commit" >../media/releases/latest.json
git tag -a "v$version" -m "Scroll Stack $version (build $code)"
git push -q origin HEAD "v$version" || echo "Push failed: run git push origin HEAD v$version"
# release notes on the public repo too (no APK there: it holds this PC's address)
notes=$(awk -v v="## $version " 'index($0, v) == 1 {on=1; next} /^## / {on=0} on' ../CHANGELOG.md)
owner=$(git remote get-url origin | sed -E 's#.*[:/]([^/]+)/[^/]+$#\1#')
GH_TOKEN="${GH_TOKEN:-$(gh auth token -u "$owner" 2>/dev/null || gh auth token)}" \
  gh release create "v$version" --verify-tag --title "Scroll Stack $version" --notes "$notes" >/dev/null \
  || echo "Public release notes failed: create them for v$version on GitHub"
echo "Released $version as scroll-stack-$code.apk (runtime $runtime), tagged v$version"

# optional copy on GitHub; the APK is already published locally, so a failure here isn't fatal
if grep -qs '^RELEASE_REPO=.' .env.local; then
  ../scripts/github-release.sh || echo "GitHub upload failed: retry with scripts/github-release.sh"
fi

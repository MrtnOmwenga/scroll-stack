#!/usr/bin/env bash
# Upload the newest APK from media/releases/ to a private GitHub repo: version history and a copy off this PC.
# Set RELEASE_REPO=owner/repo in app/.env.local (release-apk.sh runs this by itself when it's set).
# The repo must be private: the APK contains your server address and Firebase config.
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
[[ -f app/.env.local ]] && . app/.env.local
repo="${RELEASE_REPO:?Set RELEASE_REPO in app/.env.local}"
# use the account that owns the repo, whichever one gh has active (an organisation repo uses the active account)
export GH_TOKEN="${GH_TOKEN:-$(gh auth token -u "${repo%%/*}" 2>/dev/null || gh auth token)}"

if [[ "$(gh repo view "$repo" --json isPrivate -q .isPrivate)" != "true" ]]; then
  echo "$repo is not private, so the APK was not uploaded."
  exit 1
fi

read -r code runtime commit < <(node -p 'const l=require("./media/releases/latest.json"); [l.versionCode, l.runtimeVersion, l.commit ?? "unknown"].join(" ")')
version=$(node -p 'require("./app/app.json").expo.version')
apk="media/releases/scroll-stack-$code.apk"
# this version's notes from CHANGELOG.md, up to the next version heading
notes=$(awk -v v="## $version " 'index($0, v) == 1 {on=1; next} /^## / {on=0} on' CHANGELOG.md)
gh release create "v$version" "$apk" --repo "$repo" --title "Scroll Stack $version (build $code)" \
  --notes "$notes

Built from commit \`$commit\`. Runtime \`$runtime\`.

SHA-256 \`$(sha256sum "$apk" | cut -d' ' -f1)\`"

# Releasing the app

There are two ways to get a change onto your phone. Both run on your PC, because that's where the server and the signing key are.

| What changed | Command | How it arrives |
|---|---|---|
| JavaScript, styles, images: nearly everything | `scripts/publish-update.sh` | The app downloads it and shows "Update ready" |
| Native code: a new native library, a plugin, the icon | `scripts/release-apk.sh` | A new APK to install |

You don't have to work out which one you need. `publish-update.sh` refuses to publish if the installed app couldn't run the update.

## Signing key

Android installs an update only if it's signed with the same key as the app already on the phone. Create a key once, outside the repo:

```bash
mkdir -p ~/.config/scroll-stack && chmod 700 ~/.config/scroll-stack
keytool -genkeypair -storetype PKCS12 -keystore ~/.config/scroll-stack/release.keystore \
  -alias scrollstack -keyalg RSA -keysize 4096 -validity 36500 -dname "CN=Scroll Stack"
```

Keep `CN=Scroll Stack`: the release script checks for it, so that an APK signed with the debug key can't be published by mistake. Then add these lines to `~/.gradle/gradle.properties` and make the file private with `chmod 600`:

```
SCROLLSTACK_STORE_FILE=/home/you/.config/scroll-stack/release.keystore
SCROLLSTACK_STORE_PASSWORD=...
SCROLLSTACK_KEY_ALIAS=scrollstack
SCROLLSTACK_KEY_PASSWORD=...
```

**Back up the key and its password.** If you lose either, you have to uninstall the app to install a new version.

The key is backed up in Infisical: the `scroll-stack` project in a personal organization, environment `prod`. The file is stored as base64 (`SCROLLSTACK_KEYSTORE_BASE64`), next to `SCROLLSTACK_STORE_PASSWORD`, `SCROLLSTACK_KEY_ALIAS` and `SCROLLSTACK_KEY_PASSWORD`. To set up a new machine:

```bash
infisical login --save-as personal   # the account that owns the project
scripts/restore-signing-key.sh       # writes the keystore and the gradle.properties lines, printing nothing
```

If you ever make a new key, save it there too.

## Over-the-air updates

```bash
scripts/publish-update.sh
```

The script exports the app to `media/updates/<runtime>/<time>/`, and the server offers it using the [Expo Updates protocol](https://docs.expo.dev/technical-specs/expo-updates-1/) (`server/src/routes/updates.ts`). The app checks when it starts and when it comes back to the front. Tap **Restart** to switch straight away, or the update is used the next time the app starts.

The runtime version is a fingerprint of the app's native code. An update only goes to APKs with the same fingerprint.

**To undo an update**, check out the older code and publish it again. The newest publish wins.

**To see which version the phone runs**, look at the bottom of the Creators tab: the app version, the update's date and the server's commit. The server log also records each `update check`.

## APKs

```bash
scripts/release-apk.sh feature   # 1.1.0 -> 1.2.0; or fix (1.1.0 -> 1.1.1), or major (2.0.0)
```

Versions follow [semantic versioning](https://semver.org). Use `feature` for an APK that adds something, `fix` for one that only fixes things, and `major` only for a change older apps can't work with. Over-the-air updates keep the APK's version.

Before releasing, list the changes under `## Unreleased` in [CHANGELOG.md](../CHANGELOG.md) and commit. The script then:
1. raises the version name and the version code, and turns `## Unreleased` into this version's heading
2. commits that as "Release X.Y.Z" and builds and signs the APK from it, checking the signature
3. puts the APK in `media/releases/`, tags the commit `vX.Y.Z`, pushes it, and publishes the changelog entry as release notes on GitHub (without the APK)

If the build fails, undo the release commit with `git reset --hard HEAD~1` and try again. The script expects the Android SDK in `~/Android/Sdk` and a JDK; set `ANDROID_HOME` and `JAVA_HOME` if yours are elsewhere.

The server lists every release at `/apk`. Add that page to [Obtainium](https://github.com/ImranR98/Obtainium) as an HTML source, and it will offer new versions on the phone.

### Copies on GitHub (optional)

Set `RELEASE_REPO` in `app/.env.local` and each APK is also uploaded as a GitHub release, through the `gh` command. This keeps a version history and a copy away from your PC.

Use a **private** repo. The APK contains your server's address and Firebase config, and the script refuses to upload to a public one. If an upload fails, run `scripts/github-release.sh` to try again.

## Android developer verification

During 2027 Google is extending a rule that apps on certified Android phones must come from registered developers. It covers apps installed outside Google Play too. For a personal app, the free [limited distribution account](https://developer.android.com/developer-verification/guides/limited-distribution) is enough:

1. Create the account in the [Android Developer Console](https://android.google.com/developerconsole). It needs 2-Step Verification, but not a government ID.
2. Register your package name with your key's SHA-256 fingerprint. `apksigner verify --print-certs <apk>` prints it.
3. Add your phone under **Devices**, up to 50.

## Checks on GitHub

`.github/workflows/check.yml` type-checks and lints every push. It doesn't build or release anything, so GitHub never needs the signing key or access to your network.

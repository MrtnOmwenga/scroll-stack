# Setup

From a fresh clone to videos on your phone. The server was built and is run on Fedora with an AMD GPU; other Linux systems should work, but haven't been tried.

## What you need

| | For | Required? |
|---|---|---|
| Node 24 | Server and builds. It runs the TypeScript directly, so older versions won't work | Yes |
| Podman | The Postgres 17 container | Yes, or any Postgres (set `DATABASE_URL`) |
| ffmpeg | Narration speed | Yes |
| Claude API access | Scripts, replies, quizzes | Yes |
| ElevenLabs plan | Main narration and music | Yes |
| Tailscale on the PC and phone | The only way the phone reaches the server | Yes |
| Android SDK and a JDK | Building the app | Yes |
| GPU with 8 GB | Local voices for reviews and practice videos, avatars | Optional |
| Firebase project | Phone notifications | Optional |

**Cost.** The code caps spending at $19 a month for Claude and $22 for ElevenLabs. Change `CAPS` in `server/src/llm.ts` to suit your plans. Set a limit in each provider's own console too: the app's count is an estimate.

## 1. Server and database

```bash
git clone <this repo> scroll-stack && cd scroll-stack
npm ci
cp .env.example .env          # add your ElevenLabs key
npm run db:up                 # starts Postgres in podman
npm run db:migrate
npm run db:seed               # loads the curriculum and creators
npm start
```

For Claude, either set `ANTHROPIC_API_KEY` in `.env` or sign in with `ant auth login`.

Make sure you're happy with the caps first. Once the placement quiz is finished, the server starts making videos on its own, which spends money. To stop it, create an empty file called `media/hold-generation`. Review videos still get made while it's there.

## 2. Placement quiz

Open <http://localhost:8787/study/> and take the quiz. It adapts to your answers and ends with a short chat about your weak spots. No main videos are generated until it's finished, because the planner needs to know where you stand.

## 3. Music (optional)

This makes the 27 background tracks in `curriculum/music.yaml`, at about 825 ElevenLabs credits each. Without them, videos simply have no music.

```bash
node --env-file=.env -e "import('./server/src/video/music.ts').then((m) => m.generateLibrary())"
```

## 4. Your first videos

With the server running (the renderer loads narration from it):

```bash
node --env-file=.env server/src/video/cli.ts plan 10                  # what it would make next; free
node --env-file=.env server/src/video/cli.ts make <concept-id> intro  # make one video
```

## 5. The app

```bash
cd app && npm ci
cp .env.example .env.local    # set EXPO_PUBLIC_SERVER_URL to your PC's Tailscale address
```

Change `android.package` in `app/app.json` to a name of your own. Then create a signing key and build an APK, as described in [Releasing](RELEASING.md#signing-key). Install it from `http://<your-pc>:8787/apk` on your phone.

## 6. Phone notifications (optional)

Create a Firebase project and add an Android app with your package name. You need two files, and both are git-ignored:

- `app/google-services.json`, from the app's settings. Rebuild the APK after adding it.
- `firebase-service-account.json` in the repo root, from Project settings → Service accounts. **This one is a secret.**

Without them the app still works, and everything appears in its inbox.

## 7. Local voices (optional)

Reviews and practice videos are narrated on your own GPU. Without this step those two kinds of video can't be made, but the main ones still are.

`tts/local_voice.py` runs in its own environment at `tts/.venv-chatter` with Python 3.12. These are the main packages and the versions in use:

```
torch 2.9.1 (ROCm 6.4 build)    chatterbox-tts 0.1.7    snac 1.2.1
faster-whisper 1.2.1            soundfile 0.14.0        requests 2.34.2    numpy 1.26.4
```

It also expects these files, which are not in the repo:

- `tts/models/llama/<build>/llama-server`: a [llama.cpp](https://github.com/ggml-org/llama.cpp) release build
- `tts/models/orpheus/orpheus-q8.gguf`: an 8-bit GGUF of Orpheus 3B

The other models download on first use. `server/src/video/review.ts` sets `HSA_OVERRIDE_GFX_VERSION=10.3.0`, which the AMD RX 6600 needs. Remove it or change it for a different GPU.

To try it on its own:

```bash
cd tts && echo '{"jobs":[{"text":"Hello from Scroll Stack.","out":"/tmp/hello.mp3","tts":{"provider":"orpheus","voice":"leah","speed":1.2}}]}' \
  | .venv-chatter/bin/python local_voice.py
```

`kokoro_tts.py` and `qwen_voice.py` are earlier experiments that nothing uses.

## 8. Creator pictures (optional)

`scripts/avatars.py` draws them with SDXL-Turbo, using the same Python environment plus `diffusers` and `pyyaml`. It loads the model from `tts/models/sdxl-turbo/`. Without pictures, creators show their initial. The instructions are at the top of the script.

## 9. Start at boot

Edit the paths in `deploy/scroll-stack.service`, then:

```bash
cp deploy/scroll-stack.service ~/.config/systemd/user/
systemctl --user enable --now podman-restart.service scroll-stack.service
podman update --restart always cstok-db
loginctl enable-linger        # keeps it running when you're logged out
```

Logs go to `media/server.log`. Restarting the server while a video is being made loses that video, so check first that nothing is in progress.

## Network access

The server has no login. It answers only requests from the PC itself and from Tailscale's address ranges (`100.64.0.0/10` and `fd7a:115c:a1e0::/48`), and refuses the rest. That means:

- Everyone on your tailnet can use it, including people you share it with.
- Never put it behind a reverse proxy or a tunnel. Proxied requests come from the PC itself, so they'd be let in.
- Some internet providers use `100.64.0.0/10` for their own customers. If yours does, set `HOST` in `.env` to your PC's Tailscale IP so the server listens only there. The renderer and the study pages use `127.0.0.1`, so you'd need to change `mediaBase` in `server/src/paths.ts` to match.

Requests travel over plain HTTP inside Tailscale's encrypted connection.

## Backups

Git holds the code only. Back these up separately:

| What | Where |
|---|---|
| Progress, comments and messages | `podman exec cstok-db pg_dump -U cstok cstok > backup.sql` |
| Videos, music, pictures | `media/` |
| API keys, settings and the signing key | Infisical, below |

### Secrets

The secret files are backed up in [Infisical](https://infisical.com), in a project called `scroll-stack`, environment `prod`: `.env`, `app/.env.local`, `learner.txt`, the two Firebase files (stored as base64), and the release signing key with its passwords. Without the signing key, a new APK can't install over the app on the phone.

The server still reads the local files, not Infisical. It starts at boot and runs unattended, so fetching secrets at every start would make it depend on Infisical being reachable and on a login that expires. Infisical is the backup and the source of truth; the files are copied out of it when a machine is set up or a secret changes:

```bash
infisical login --save-as personal        # the account that owns the project
scripts/restore-secrets.sh                # writes any of the files that are missing; prints no values
scripts/restore-secrets.sh --overwrite    # after changing a secret in Infisical, then restart the server
```

Claude isn't in Infisical: the server signs in with `ant auth login`, which renews itself and is redone with that command on a new machine.

## Making it yours

- **Who it teaches.** Describe yourself in a file called `learner.txt` in the repo root: your background, your goals, what you care about. Every prompt uses it, and it's git-ignored. Restart the server after changing it. Without the file, the videos are written for a general software engineer.
- **What it teaches.** Edit `curriculum/concepts.yaml`, run `npm run curriculum:check` (needs Python with PyYAML), then `npm run db:seed`.
- **Who teaches it.** Creators, voices and styles are in `curriculum/personas.yaml`.

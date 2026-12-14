# Scroll Stack

A TikTok-style Android app that teaches computer science, for an audience of one.

You scroll through short animated videos made by a cast of AI creators. Like what you understood, bookmark what you didn't, ask questions in the comments, and the app decides what to show you next and when to bring something back. It generates new videos overnight, so the feed doesn't run out.

It runs on your own PC and your own phone. There are no accounts and no hosted version: you bring your own API keys, and your progress stays in a database on your machine.

## What it does

- **Makes its own videos.** Claude writes the script, ElevenLabs or a local model narrates it, and Remotion renders it with code, diagrams and word-synced captions.
- **Follows a map.** 345 concepts in 12 tracks, from binary numbers to system design, linked by prerequisites. A placement quiz finds your starting point.
- **Brings things back.** Spaced repetition schedules each concept. A review is a new video from a different angle, not a rerun.
- **Listens to your comments.** Creators reply in character. What you ask shows what you misunderstood, and the next review addresses it. You can also message a creator directly.
- **Makes you recall, not just watch.** Quiz cards and short "your turn" practice videos are mixed into the feed, and there's a longer test and chat each week.
- **Works offline.** The next videos are downloaded ahead of time, and your likes and comments sync later.
- **Stays inside a budget.** Monthly spending caps for each provider, checked before every call.

## The cast

| Creator | Teaches |
|---|---|
| Dex | Data structures, algorithms, interview patterns |
| Juno | How computers work |
| Tess | Databases, PostgreSQL, data engineering |
| Remy | Languages, backend, frontend |
| Rook | DevOps and cloud |
| Vex | Security |
| Mara | System design and architecture |
| Kit | AI engineering and Python |

Seven reviewers (Bram, Wren, Pax, Ines, Ola, Sage and Fitz) make the review videos, and Bea and Moss host the short practice ones. All of them are fictional and labelled as AI in the app.

## How it fits together

```
Android phone                        Your PC
┌──────────────┐    Tailscale    ┌──────────────────────────────────────┐
│  Expo app    │◄───────────────►│ Fastify server ── Postgres           │
│  feed, chat  │                 │   └─ worker: plan → script → voice   │
│  offline     │◄── FCM push ────│              → render → schedule     │
└──────────────┘                 │ web pages: placement, weekly, map    │
                                 └──────────────────────────────────────┘
                                     │ Claude API   │ ElevenLabs   │ local GPU voices
```

| Folder | What's in it |
|---|---|
| `app/` | The Android app (Expo, React Native) |
| `server/` | API, background worker and video pipeline (Node 24, TypeScript run directly) |
| `server/public/` | Web pages: placement quiz, weekly session, mind map |
| `studio/` | Video templates (Remotion) |
| `curriculum/` | Concepts, placement questions, creators and music, as YAML |
| `tts/` | Local narration in Python |
| `db/migrations/` | Database schema |
| `scripts/`, `deploy/` | Releases, avatars, systemd service |

## Getting started

You need a Linux PC that stays on, an Android phone, [Tailscale](https://tailscale.com) on both, a Claude API account and an ElevenLabs plan. A GPU is needed for review and practice videos. The main videos work without one.

- **[Setup](docs/SETUP.md)**: from a fresh clone to videos on your phone
- **[Architecture](docs/ARCHITECTURE.md)**: how the feed, videos, reviews and budget work
- **[Releasing](docs/RELEASING.md)**: over-the-air updates, signed APKs, Android developer verification

Background reading: the [learning research behind the design](docs/IDEAS.md), the [full curriculum](CURRICULUM.md), the [original spec](docs/SPEC.md) and the [to-do list](docs/TODO.md).

> [!WARNING]
> **The server has no login.** It accepts requests only from the PC itself and from Tailscale addresses, so anyone on your tailnet can use it. Don't expose it to the internet or put it behind a reverse proxy: proxied requests would look local and be let in. See [Network access](docs/SETUP.md#network-access).

## Development

```bash
npm ci && (cd app && npm ci)
npm run check       # type-checks and lints everything; also runs on every push
```

## Third-party parts

Some tools and models this project uses have their own terms, including [Remotion](https://www.remotion.dev/docs/license), which needs a paid licence for larger companies, the ElevenLabs voices and music, and the local voice and image models. Check them before using this for anything beyond yourself. The repo contains no generated videos or music, and no model weights.

Topic coverage was guided by [Teach Yourself CS](https://teachyourselfcs.com), [OSSU](https://github.com/ossu/computer-science), [roadmap.sh](https://roadmap.sh) and [NeetCode](https://neetcode.io). None of them is affiliated with this project.

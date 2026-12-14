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

## How this was built

I had the idea because I learn easily from tech videos in my feed, and kept putting off a proper course. I built the first version over a long weekend with [Claude Code](https://claude.com/claude-code), which wrote most of the code and documentation. The commits say so.

My part was deciding what to build, using it, and saying what wasn't good enough. Some of the decisions that shaped it:

- **No quiz pauses mid-video.** I didn't want videos to stop and wait for an answer. Creators pin a "what would happen if" question in the comments instead, and answer it later.
- **Separate creators for reviews.** Making reviews with local voices keeps them affordable, but a creator would have sounded different from one video to the next. New characters solved that.
- **Voices chosen by ear.** I compared several local models before picking two, and settled on a cheaper ElevenLabs model after hearing no difference.
- **Follow-ups never repeat.** A follow-up has to teach something new. Explaining the same thing another way is a review's job.
- **Comments shape the reviews.** What I ask shows what I haven't understood, so it decides what the next review covers and when it arrives.

I'm now using the app to learn, and applying what I learn back to it.

## Licence

[MIT](LICENSE) for the code and documentation in this repo. `app/LICENSE` covers the Expo template the app started from.

### Third-party parts

Some tools and models this project uses have their own terms, including [Remotion](https://www.remotion.dev/docs/license), which needs a paid licence for larger companies, the ElevenLabs voices and music, and the local voice and image models. Check them before using this for anything beyond yourself. The repo contains no generated videos or music, and no model weights.

Topic coverage was guided by [Teach Yourself CS](https://teachyourselfcs.com), [OSSU](https://github.com/ossu/computer-science), [roadmap.sh](https://roadmap.sh) and [NeetCode](https://neetcode.io). None of them is affiliated with this project.

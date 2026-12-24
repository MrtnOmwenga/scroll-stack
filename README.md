# Scroll Stack

A TikTok-style Android app that teaches computer science, for an audience of one.

You scroll through short animated videos made by a cast of AI creators. Like what you understood, bookmark what you didn't, ask questions in the comments, and the app decides what to show you next and when to bring something back. It generates new videos overnight, so the feed doesn't run out.

It runs on your own PC and your own phone. There are no accounts and no hosted version: you bring your own API keys, and your progress stays in a database on your machine.

## Features

**Feed**
- Vertical video feed with double-tap to like, hold for 2x speed, scrubbing and bookmarks
- Two moods: **Quick break** (the default; short, light things first, no quizzes) and **Study** (everything, with videos saved for later first), because a feed that asks for effort every time stops being opened ([decision](docs/decisions/002-quick-break.md))
- "Lost me" marks where you stopped following with one tap, no typing; a later review re-explains that part
- Works offline: upcoming videos download ahead, and likes and comments sync later
- A video counts as watched only after about 90% has really played; unfinished ones come back
- Watch history, grouped by day, to find a video again
- Creator profiles, and an inbox with push notifications

**Video generation**
- Claude writes the script, ElevenLabs or a local model narrates it, and Remotion renders it with code, diagrams, trees and word-synced captions
- A background worker tops up the feed overnight, at the pace you actually watch
- 15 AI creators and reviewers with their own voices and styles, plus two hosts for short practice videos
- Background music matched to each video's mood and lowered under the voice

**Learning**
- 345 concepts in 12 tracks, from binary numbers to system design, linked by prerequisites
- An adaptive placement quiz that finds your starting point
- Spaced repetition, where each review is a new video from a different angle
- Follow-up videos that go deeper on concepts you engage with
- Quiz cards and "your turn" practice in the feed, and a weekly test with a tutor chat
- An interactive map of every concept, coloured by how well you know it

**Conversations**
- Creators reply to your comments in character, and you can message them directly. Comments and messages can include a screenshot or photo, and text can be long-pressed to copy
- Creators remember what you've asked about a topic anywhere in the app, not just in the current chat ([why](docs/decisions/001-topic-memory.md))
- An "Ask anyone" group chat for general questions: the creator who teaches the topic answers, and another can add an angle
- What you ask shows what you misunderstood, and the next review addresses it
- Creators add a drawing to a reply when the answer has a shape to it (a tree, a flow, steps through an array or code, a comparison); `#draw` asks for one
- Add `#video` to a comment or message and the answer comes back as a short video with its own diagrams, code or comparisons, made on your GPU in about two to three minutes; `@name` picks who answers
- Questions that run ahead of the curriculum get a short answer now and are saved for that topic's own video, which opens with them; `#later` saves one on purpose, `#now` makes that topic next
- Hold the mic to ask by voice: speech becomes text on the PC (whisper, primed with your topics) and lands in the box to check before sending
- A speaker on each creator reply reads it aloud in a voice matched to that creator, generated locally on the CPU

**Running it**
- Monthly spending caps for each provider, checked before every call
- One GPU shared by priority: videos you ask for go ahead of background work, and the voice model stays loaded between requests
- Over-the-air app updates served from your own PC, and signed APK releases
- Private by design: reachable only over Tailscale, with your progress in your own database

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

## Licence

[MIT](LICENSE) for the code and documentation in this repo. `app/LICENSE` covers the Expo template the app started from.

### Third-party parts

Some tools and models this project uses have their own terms, including [Remotion](https://www.remotion.dev/docs/license), which needs a paid licence for larger companies, the ElevenLabs voices and music, and the local voice and image models. Check them before using this for anything beyond yourself. The repo contains no generated videos or music, and no model weights.

Topic coverage was guided by [Teach Yourself CS](https://teachyourselfcs.com), [OSSU](https://github.com/ossu/computer-science), [roadmap.sh](https://roadmap.sh) and [NeetCode](https://neetcode.io). None of them is affiliated with this project.

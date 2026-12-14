# Original spec

Written before the first line of code, when the project was called CS TikTok, and kept as a record of the plan. Parts of it changed while building; [ARCHITECTURE.md](ARCHITECTURE.md) describes what exists.

A personal, TikTok-style Android app for learning computer science, the skills behind backend, platform and architecture work, and interview patterns. Short, fun, animated videos made by a cast of AI "creators". It should never feel like a chore or a lecture.

## Goals

- Learn the *science* (data structures and algorithms, how computers work, databases, networking, systems) and the *skills* (backend → architect / forward deployed engineer) in an order that never jumps too far ahead.
- Make it stick: retrieval practice (quizzes), spaced revisits, and several explanations from different angles.
- Never run out of videos, and never think about it.

## Curriculum

**Sources**
- CS fundamentals: teachyourselfcs.com, OSSU CS
- Skills: roadmap.sh, using the role and skill roadmaps below
- Interviews: NeetCode 150, taught as ~15 patterns. Code is in **Python**.
- roadmap.sh best practices: AWS, API Security, Backend Performance, Code Review (Frontend Performance only with the frontend track)

**Role spine (in order):** backend → DevOps → DevSecOps → data engineering → software architect → forward deployed engineer → frontend (optional)

**Skill roadmaps (depth):** Computer Science, Data Structures & Algorithms, LeetCode, System Design, Design and Architecture, API Design, Code Review, TypeScript/JavaScript, Python, Go, SQL, **PostgreSQL (deep track)**, Redis, Shell/Bash, Linux, Git and GitHub, Docker, Kubernetes, Terraform, AWS + Cloud Computing, Node.js, AI Agents, Prompt & Context Engineering, Claude Code. Optional: React, Next.js.

**Single "when would you use this?" videos:** GraphQL, MongoDB, Elasticsearch. **Left out:** other languages and frameworks, vibe coding, AI product builders, Cloudflare, design systems.

**Concept graph:** every concept is a node with prerequisites. Nodes are de-duplicated across roadmaps, so "what is Docker" appears once. A concept unlocks once its prerequisites are liked. Tracks run in parallel; interview patterns are gated on the data structures they use.

## Placement quiz (first)

- One sitting at the PC, in a desktop "study room" web page served by the PC.
- Adaptive, ~80–120 questions covering every track above, then a chat that probes the shaky areas.
- Outcome: a mastery estimate per concept. Concepts I've mastered become quick refreshers; shaky ones start from intro. It's a check of confidence as much as knowledge.

## Video types

| Type | Purpose |
|---|---|
| Intro | First contact with a concept: hook, intuition, one example |
| Deep dive | Mechanics, trade-offs, code |
| Pattern | A LeetCode pattern: recognise it, then the template, with 1–2 problems |
| Pro tip | A best practice you can use at work tomorrow |
| Revisit | Cool facts, a real incident or problem the concept solved, or a hypothetical fix |
| Compare | "When would you use X vs Y?" |

45–90 s each, one idea per video, a hook in the first 2 seconds, word-synced captions, and music.

## Creator personas

A cast of AI creators. Each owns one or more topics and has its own name, avatar, voice, video style and personality, so the feed rotates styles (hype and playful / chill and clever / story-driven).

Draft cast (names and avatars to be decided):
- **DS&A + interview patterns.** Hype and playful.
- **Systems + Linux + networking.** Chill and clever.
- **Databases + Postgres + data engineering.** Calm, precise, loves a query plan.
- **DevOps + cloud + Kubernetes + Terraform.** Dry humour, outage war stories.
- **Security / DevSecOps / API security.** Story-driven: real hacks and breaches.
- **Architecture + system design + API design.** Story-driven: how big systems broke and got fixed.
- **AI agents + forward deployed engineering + Python.** Playful, hands-on.

**Profiles:** tapping a creator opens their grid of rendered videos. Unlocked videos play normally. Videos ahead of my progress show a "you're ahead" badge but can still be watched.

**Cross-talk:** other creators comment on a video when it touches their topic, at most 1–2 per video so it stays signal, not noise. When I ask a question, a router picks the best creator to answer. If an angle from another field would help, a second creator adds an alternative explanation.

## Interactions

- **Like** = understood. **Save** = need to revisit. Both together = understood a bit but it's tricky.
- **Implicit signals:** watch time, rewatches, skips.
- **Quiz cards** in the feed every 5–7 videos, poll style, answered from memory.
- **Comment questions:** a pinned "think about this" question on about 1 in 4 videos, always optional. No streaks, no nagging.
- **My comments** get live replies from creators.
- **Spaced repetition (FSRS):** saved items come back within days and liked items after weeks. This schedules the revisit videos.

## Feed supply ("never run out")

- The PC tracks my 7-day average of videos watched per day and keeps a buffer of about 3 days of unwatched videos.
- The nightly batch tops up to the buffer. A low-water mark (under 1 day left) triggers an immediate batch, with no UI.
- If the buffer still runs dry, the feed quietly fills with revisits and quizzes from saved items.
- The phone pre-downloads the buffer, so scrolling works offline or when the PC can't be reached.

## Notifications

- A creator replied to my comment: tapping opens the video with the thread expanded.
- Revisit nudges: "3 saved videos are due".
- Weekly session reminder (weekend).
- No "new batch" notifications: batches just arrive.

## Weekly session

At the PC, in the study room: a test on the week's videos, then a chat. Results feed the mastery model and the next week's plan.

## Architecture

**Phone (Android):** Expo / React Native, installed as an APK.
- Vertical pager with `expo-video`.
- Local SQLite holds the feed, reactions, comments and an outbox.
- A download manager pre-fetches the buffer over Tailscale.
- Push notifications go through Expo push / FCM.
- **Comment fallback:** if the PC is unreachable, the app calls the Claude API directly. The key is kept in the Android secure store; the thread syncs back to the PC later.

**PC (Ryzen 7 5700X, 32 GB, always on):** everything else, reached securely over **Tailscale**.
- API: Node/TypeScript (Fastify).
- Postgres in podman.
- Video files served from local disk (686 GB free; videos ≈ 55 GB/year).
- Worker that:
  - runs the nightly and low-water batches;
  - writes scripts and quizzes with Claude;
  - generates TTS narration per persona voice (ElevenLabs, with timestamps for captions);
  - renders with Remotion (Manim optional for maths-heavy visuals);
  - mixes music with ffmpeg;
  - schedules spaced revisits and sends push notifications.
- Study room web page for the placement quiz and weekly sessions.

**Budget:** $50/month cap across Claude and ElevenLabs, enforced with a provider spend limit plus app-side counters. A bigger model writes curriculum and scripts; a smaller one handles comments and routing.

## Data model (first pass)

- `concepts`, `concept_edges`, `tracks`, `personas`
- `videos`: concept, type, persona, script, assets, status
- `watch_events`, `reactions`, `review_schedule` (FSRS state per concept)
- `comments`: threaded; author is me or a persona
- `notifications`
- `quiz_items`, `quiz_answers`, `mastery` (per concept), `sessions` (placement / weekly)
- `budget_ledger`

## Build plan

1. **Fri night:** concept graph v1 across all tracks, the placement quiz bank, and the persona cast. I review them.
2. **Sat:** placement quiz in the study room, PC API and database, and the video pipeline, which renders the first ~10–15 videos.
3. **Sun:** the Expo app (feed, like/save, quiz cards, comments with live replies, profiles, notifications), Tailscale and the APK install.
4. **Next:** cross-talk router tuning, adaptive batch sizing, the weekly session, and a visual mind map in the app.

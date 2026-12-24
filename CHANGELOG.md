# Changelog

Scroll Stack follows [semantic versioning](https://semver.org). The version is the Android app's: a new
feature in an APK raises the minor number, a fix-only APK the patch number. Between APKs, changes reach the
phone as over-the-air updates or run on the server, and are listed under **Unreleased** until the next APK.
The server reports the commit it's running at `/api/version`, and the app shows it at the bottom of the
Creators tab.

## Unreleased

### App (over-the-air update)
- Quick break and Study at the top of Home. Quick break, the default after half an hour away, puts bites and short
  reviews first, then the shortest new videos, with no quiz cards. Study is the full feed. ([why](docs/decisions/002-quick-break.md))
- "Lost me" on each video: one tap marks where you stopped following, and a later review goes over that part again.
- The bookmark is now "later": saved videos stay out of Quick break and come first in Study.

### Server
- `/api/feed?mode=quick|study`, and `/api/videos/:id/lost`, which keeps what the narration was saying at the tap.
- Understanding checks and reviews use the "lost me" taps alongside comments.

## 1.1.0 (2026-12-17)

### App (needs the new APK)
- Voice notes: when the message box is empty, hold the mic to talk, slide left to cancel. The words land in
  the box to check before sending. Works in comments, direct messages and Ask anyone.
- Read aloud: a speaker on each creator reply reads it in a voice matched to that creator.
- The app's version, update date and the server's commit show at the bottom of the Creators tab.

### Server
- `/api/transcribe`: voice notes to text with whisper on the CPU, primed with creator names and recent topics.
  "Hashtag video" and "at Ines" become `#video` and `@ines`.
- `/api/speak`: replies read aloud by Kokoro on the CPU (about 10 seconds for a 100-word reply), kept after the
  first time.
- `/api/version`: the commit the server is running.
- Main video scripts: one running example, show before naming, one wrong idea, a closing mental model; 60-150
  seconds fitted to the topic; an optional panel for what an algorithm is holding.

## 1.0.0 (2026-12-15)

The first version, built 11-15 December 2026 and released as three APK builds (1-3, without version tags).

- **Feed:** a TikTok-style feed of AI creators' videos, offline downloads, likes, saves, history, creator pages.
- **Videos:** Claude-written scripts, ElevenLabs and local voices, Remotion rendering with diagrams, code,
  arrays and trees; reviews, bites, follow-ups and videos on request (`#video`).
- **Learning:** placement quiz, spaced repetition, weekly session, concept map, understanding judged from
  comments.
- **Conversations:** comments, direct messages and Ask anyone, with images, drawings (`#draw`), topic memory,
  and questions saved for later (`#later`, `#now`).
- **Running it:** over-the-air updates from the PC, push notifications, budget caps.

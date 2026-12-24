# 002: A quick-break mode, and one-tap capture instead of typing

**Status:** accepted, December 2026, to be measured in January 2027. **Code:** `server/src/routes/feed.ts`
(`/api/feed?mode=`, `/api/videos/:id/lost`), `server/src/understanding.ts`, `app/App.tsx`,
`app/src/feed/VideoCard.tsx`.

## Context

After about two weeks of real use, the app worked well when it was opened, and then it stopped being opened.

| | 13-16 December | 17-25 December |
|---|---|---|
| Sessions | 13, mostly 15 to 75 minutes | 1, with nothing watched |
| My comments and messages | 65 (43 on one day, across 12 videos) | 0 |
| App opens seen by the server | about 170 | 2 |

31 finished videos were waiting unopened. Most activity was between 8pm and 2am. Bites (practice shorts) had the
highest share watched, about 81% on average; intro videos the lowest, about 27%, because I stopped them to ask
questions.

My own account matched the numbers. Every video felt like a commitment. A creator pins a question, the comments
invite a reply, and `#video`, `#later` and the follow-ups all ask for something. Social media is easy to open
because any video can be ignored at no cost. Here, ignoring one felt like wasting it, so on a short break I didn't
open the app at all. The app had one mode, study, and asked for it every time.

## Options

1. **Shorter videos everywhere.** This cuts the time per video, not the feeling that each one asks for work, and it
   undoes [the script rules](../../server/src/video/write.ts) that made the videos teach better.
2. **Ask for a mood on every open** (a "quick break or study?" prompt). Explicit, but it puts a decision in front of
   the thing I wanted to make effortless.
3. **Two modes, with the light one as the default**, and one-tap ways to put something off.
4. **Nothing in the app; better habits.** The data says the habit followed from the design, so it wouldn't last.

## Decision

Option 3.

- **Quick break is the default** each time the app opens, and again after half an hour away. Its feed puts light
  things first (bites, and reviews of concepts that are due, shortest first), then new videos from shortest to
  longest. It has no quiz cards. **Study** is the feed as it was, one tap away at the top of Home.
- **"Lost me here"** is a button on the video. One tap records the moment, and the server keeps what the narration
  was saying then (from the scene timings in the video's `props.json`). The understanding check reads these taps
  next to my comments, and a concept's next review is told to re-explain those parts another way. I get the help
  without having to say what I didn't follow.
- **"Later"** is the bookmark, relabelled. A video saved for later stays out of Quick break and comes first in Study
  until I watch it to the end or comment on it. It replaces "revisit", which I had used once.

No new content or costs: the feed, bites, reviews and understanding checks already existed.

## How to tell if it worked

Measure around 8 January 2027, two weeks after the change:

- **Opens:** days with at least one session, compared with 17-25 December (one day).
- **Short sessions:** sessions under 10 minutes. These barely existed before, and they're what a break looks like.
- **Depth isn't lost:** some Study sessions still happen, with questions in them.
- **The taps get used:** "lost me" and "later" taps, and whether reviews made after a "lost me" tap are watched.

If opens don't recover, the next candidates are quieter, more specific notifications ("a 40-second bite on hash
maps") and gathering saved and marked items into a study session, so effort happens in one planned place.

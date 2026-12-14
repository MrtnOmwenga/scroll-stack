# Architecture

One Node process on your PC does nearly everything: it serves the API, the web pages and the media files, and runs a background worker that keeps the feed stocked. State lives in Postgres and files live in `media/`. The phone keeps a cache so it works offline.

Each source file starts with a comment explaining its rules in detail. This page is the overview.

## The life of a video

1. **Plan** (`video/plan.ts`). Picks concepts whose prerequisites you've seen and that you don't already know, rotating between tracks, shallowest first.
2. **Write** (`video/write.ts`). Claude writes a script as structured scenes: a hook, steps, code, diagrams, an outro, a quiz question and sometimes a question to pin in the comments. Nightly scripts go through the Message Batches API, at half price.
3. **Narrate** (`video/voice.ts`). ElevenLabs reads each scene and returns the timing of every word, which drives the captions and animations.
4. **Render** (`video/render.ts`, `studio/`). Remotion turns the scenes into a vertical MP4, with music ducked under the voice.
5. **Publish.** The video enters the feed, and the worker moves on to the next.

### Kinds of video

| Kind | Purpose | Written by | Voice |
|---|---|---|---|
| Main | First contact with a concept, or a deep dive, pattern, tip or comparison | Opus | ElevenLabs |
| Follow-up | New material on a concept you showed interest in | Opus, from angles planned by Haiku | ElevenLabs |
| Review | A concept that's due, explained another way | Haiku | Local |
| Bite | Short practice with a "your turn" countdown | Haiku; facts checked by a second pass | Local |
| Answer | Your question, asked with `#video`, answered as a video | Haiku, by the reviewer whose style fits | Local |

## Videos on request

Writing `#video` in a comment or a direct message asks for the answer as a video (`video/requests.ts`). Haiku picks the reviewer whose style fits the question, unless you name one with `@name`, and that reviewer replies at once that a video is coming. The script answers exactly what you asked, starts from what the conversation shows you're stuck on, and reuses a picture from the video you asked under when one fits. When it's ready, the "coming" reply becomes the video, it goes to the front of the feed, and you get a notification. Five requests a day at most.

## Sharing the GPU

Local narration and rendering go through priority queues (`gpu.ts`). A request's narration and render go ahead of reviews and bites, and background narration is handed over one clip at a time, so a request never waits behind a whole batch. The voice process (`tts/local_voice.py --serve`) stays loaded for ten minutes after its last clip, then exits and frees the GPU. Only one voice model is on the 8 GB card at a time.

## Keeping the feed stocked

The worker (`worker.ts`) runs every 10 minutes. It aims for about three days of unwatched videos at your recent pace, and never plans faster than your remaining ElevenLabs credits can sustain. It tops up at 03:00, or sooner when less than a day's worth is left. Nothing is generated until the placement quiz is done.

## Knowing what you know

- **Placement** (`quiz/engine.ts`). An adaptive quiz over the concept graph. Knowing a hard concept implies you know its prerequisites, so it doesn't have to ask about everything.
- **Signals.** Like means understood, bookmark means bring it back. A video counts as watched only after about 90% of it has really played, and skipping ahead doesn't count. Unfinished videos come back.
- **Spaced repetition** (`srs.ts`). One schedule per concept, based on a simple version of SM-2. Likes, bookmarks, quiz answers and finished reviews move the next date.
- **Understanding** (`understanding.ts`). About 20 minutes after you comment on or message about a concept, Haiku judges whether you've got it, lists the gaps, and sets when it returns. The next review is written for those gaps.

## Conversations

- **Comments** (`replies.ts`). The video's creator answers first. A creator from a related field may add a second angle.
- **Messages** (`routes/messages.ts`). Ask any creator anything. The question is tagged with a concept, so it counts towards your reviews.
- **Presence** (`presence.ts`). A reply that lands while you have the thread open is stored as read and doesn't buzz the phone.

## The app

- `app/src/feed/`: the video pager, quiz cards and comments
- `app/src/screens/`: profiles, chat, inbox, and the web pages shown inside the app
- `app/src/components/`: shared interface pieces
- `app/src/lib/`: API client, offline cache, push notifications

Upcoming videos download in advance. Actions taken offline wait in an outbox and are sent later. Comments and messages carry an ID chosen by the phone, so sending one twice doesn't create it twice.

Colours and fonts are defined in `app/src/theme.ts`, `server/public/brand.css` and `studio/src/theme.ts`. Keep the three in step.

## Models and money

All Claude calls go through `llm.ts`. It picks the model, checks the monthly cap before each call, and records the cost in the `budget_ledger` table. Opus writes main videos and replies to you; Haiku does the short and frequent work. ElevenLabs spending goes into the same table.

## Database

The schema is in `db/migrations/`, applied in order by `npm run db:migrate`. The main groups of tables:

| Tables | Hold |
|---|---|
| `tracks`, `concepts`, `concept_edges`, `personas`, `quiz_questions` | The curriculum, loaded from YAML by `npm run db:seed` |
| `mastery`, `review_schedule`, `concept_understanding` | What you know, and when each concept returns |
| `videos`, `concept_angles`, `concept_angle_plans` | Videos and planned follow-ups |
| `watch_events`, `reactions`, `feed_answers`, `quiz_sessions`, `quiz_answers` | What you did |
| `comments`, `messages`, `chat_messages`, `notifications`, `devices` | Conversations and notifications |
| `budget_ledger` | Spending |

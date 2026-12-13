# To do

Details for most items are in [IDEAS.md](IDEAS.md). Updated 2026-12-13.

## MVP: finish now, in this order

### 1. How videos are written (prompt changes; cheap, and every video after benefits)
- [ ] Hooks are questions, paradoxes or surprising claims; videos end on a question to answer in your head.
- [ ] Explain first, name after.
- [ ] Faster narration, paced per creator (Rook stays slower).
- [ ] Each creator gets favourite formats (invent-it chain, toy world, sustained metaphor, spot the difference, bug hunt, incident replay…); creators stay distinct.
- [ ] Pinned questions become "what happens if…" scenarios, answered by the creator.

### 2. Bites: 15–30 s local-voiced shorts, mixed in throughout the feed
- [ ] Formats: **spot the bug**, **this or that**, **pattern cue**, **numbers to know**, **work tip**. No origin stories, company teardowns or myth busts.
- [ ] Spot the bug, this or that and pattern cue only use concepts already watched (practice and interleaving). Numbers and work tips may be new.
- [ ] Hosted by one or two new bite hosts on spare Orpheus voices (tara, jess, mia, zoe, leo), distinct from the reviewers.
- [ ] Written by Haiku, using the existing scene animations (code, compare, fact). Numbers and tips get a second cheap model pass that checks each fact; anything uncertain is dropped.
- [ ] Mixed in throughout: about one bite per three videos, more once the day's new videos and reviews run out.

### 3. Reviews look as good as the originals
- [ ] Reviews reuse the original video's best visual scene (its diagram, array or code animation) instead of text notes only.

### 4. Music
- [ ] **Music library**: 3–4 tracks per creator, 60 s, instrumental, music_v2_5, about 825 credits each. Each track tagged with a mood (mystery, tension, wonder, hype, calm, playful…) as well as a creator, so the script asks for the mood that fits. Samples so far: dex-1 (hype), juno-1 (calm/wonder), rook-1 (tension).
- [ ] Music under each video: up in the hook, transitions and outro; ducked under dense explanation. Reviews and bites get calm/playful tracks from the same library.

### 5. App
- [ ] **Double-tap = got it**, with a heart burst where you tapped; a single tap pauses after a ~0.25 s wait (to tell it from a double).
- [ ] **Right rail order**: creator, ♥ got it, 💬 comments, ★ revisit; sit lower, like TikTok.
- [ ] **Scrubbing**: a thumb-high strip along the bottom; a sideways swipe anywhere in it moves the video *relative* to where it is; the bar thickens and shows "0:32 / 1:20" while scrubbing; vertical swipes still change videos.
- [ ] **Caught up**: when the feed truly runs out, a "you're caught up" screen with a nudge to a quiz or early reviews.

### 6. Bugs
- [ ] The 🔖 on the outro's "save to revisit" pill renders as 🚀 (emoji font in the render browser).

## After the MVP

### Producing something, lightly
- [ ] Poll stickers that don't pause the video; they show right/wrong at the reveal. If they get skipped a lot, show fewer.
- [ ] Pretest cards before a new topic arc: tapping a choice locks it in with a burst and the card morphs straight into the answering video (no "next video" text). A chip appears at the reveal moment: "you guessed B ✓/✗".

### Visuals
- [ ] One evolving picture per video instead of slides that reset.
- [ ] Shared colour meanings across all creators (memory, disk, network, error…).
- [ ] Captions shorten when the screen is busy; caption style per creator.

### Later
- [ ] The feed learns which formats and creators help you retain (quiz results days later), and shifts the mix.
- [ ] Creators call back to each other, recurring characters and worlds, occasional disagreements, examples from your stack.
- [ ] Weekly session: teach a confused creator.
- [ ] More reviewers on the spare Orpheus voices if three feel repetitive.
- [ ] Phone fallback to Claude when the PC is down (needs an API key; low priority).

## Done
- [x] Main videos on ElevenLabs v4 Turbo (half the credits of v4, no audible loss).
- [x] Scripts through the Message Batches API at half price; replies and chats stay real-time.
- [x] Reviews by three reviewer personas (Bram: myth bust on dan, Wren: new analogy on leah, Pax: what-if on zac), Haiku scripts, local Orpheus voices at 1.2x checked with whisper, made for concepts due within a day and shown instead of reruns. Kokoro, Qwen3-TTS and Chatterbox were tried and dropped.
- [x] Follow-ups: new material (apply, problem, pitfall, internals, compare) on concepts you liked or commented on; Haiku plans how many each deserves; up to 30% of each refill within the same budget.
- [x] Finishing a video without reacting schedules one light review a week later.

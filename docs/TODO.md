# To do

Decided and waiting, in rough order. Details for most items are in [IDEAS.md](IDEAS.md).

## Voices (decided 2026-12-13)
- [x] **Main videos**: ElevenLabs v4 Turbo, same voices as before (half the credits of v4, no audible loss).
- [x] **Reviews**: three reviewer personas (Bram: myth bust, Wren: new analogy, Pax: what-if) instead of each creator recapping their own video, so voices never have to match. Scripts by Haiku (~$0.001 each), voices local on the GPU with Orpheus (leah, dan, zac at 1.2x), checked against the script with whisper. Made for concepts due within a day; the feed shows the review in place of a rerun. Kokoro, Qwen3-TTS and Chatterbox were tried and dropped.
- [ ] **Review visuals**: reviews reuse the original video's best visual scene (its diagram, array or code animation) instead of text notes only; music from the mood library once it exists.
- [ ] Spare Orpheus voices (tara, jess, mia, zoe, leo) for more reviewers if three feel repetitive.

## Content supply (decided 2026-12-13)
- [x] **Follow-ups**: further videos on concepts you liked or commented on, each bringing new information (apply, problem, pitfall, internals, compare). Haiku plans how many each concept deserves (0-10) once; up to 30% of each refill, same ElevenLabs budget. Re-explaining is the reviews' job, never a follow-up's.
- [x] Finishing a video without reacting schedules one light review a week later.
- [ ] An empty feed (credits used up) could fall back to early reviews and quiz cards.

## Music
- [ ] **Music library**: generate the rest (about 3–4 tracks per creator, 60 s, instrumental, music_v2_5, about 825 credits each). Tag each track with a **mood** as well as a creator (mystery, tension, wonder, hype, calm, playful…) so the script can ask for the mood that fits the content. Samples so far: dex-1 (hype), juno-1 (calm/wonder), rook-1 (tension). Spread over two months if credits are tight.

## Cost
- [x] **Batch API for scripts**: overnight script writing through Message Batches at half price. Replies and chats stay real-time.

## App
- [ ] **Double-tap = got it**, with a heart burst where you tapped; a single tap pauses after a ~0.25 s wait (to tell it from a double).
- [ ] **Right rail order**: creator, ♥ got it, 💬 comments, ★ revisit; sit lower, like TikTok.
- [ ] **Scrubbing**: a thumb-high strip along the bottom; a sideways swipe anywhere in it moves the video *relative* to where it is; the bar thickens and shows "0:32 / 1:20" while scrubbing; vertical swipes still change videos.
- [ ] **Pretest card**: tapping a choice locks it in with a burst and the card morphs straight into the answering video (no "next video" text). A chip appears at the reveal moment: "you guessed B ✓/✗".

## Bugs
- [ ] The 🔖 on the outro's "save to revisit" pill renders as 🚀 (emoji font in the render browser).

## Phase 1: how videos are written
- [ ] Faster narration, paced per creator (Rook stays slow).
- [ ] Hooks are questions, paradoxes or surprising claims; videos end on a question to answer in your head.
- [ ] Explain first, name after.
- [ ] Each creator gets favourite formats (invent-it chain, toy world, sustained metaphor, myth bust, spot the difference, bug hunt, incident replay…); creators stay distinct.
- [ ] Pinned questions become "what happens if…" scenarios, answered by the creator.
- [ ] Music under each video: up in the hook, transitions and outro; ducked under dense explanation.

## Phase 2: producing something, lightly
- [ ] Poll stickers that don't pause the video; they show right/wrong at the reveal.
- [ ] Pretest cards before a new topic arc.
- [x] Revisits become a second take from a reviewer (myth bust, new analogy, what-if), not a rerun.
- [ ] If polls get skipped a lot, show fewer.

## Phase 3: visuals
- [ ] One evolving picture per video instead of slides that reset.
- [ ] Shared colour meanings across all creators (memory, disk, network, error…).
- [ ] Captions shorten when the screen is busy; caption style per creator.

## Later
- [ ] The feed learns which formats and creators help you retain (quiz results days later), and shifts the mix.
- [ ] Creators call back to each other, recurring characters and worlds, occasional disagreements, examples from your stack.
- [ ] Weekly session: teach a confused creator.
- [ ] Phone fallback to Claude when the PC is down (needs an API key; low priority).

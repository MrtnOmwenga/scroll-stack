# To do

Details for most items are in [IDEAS.md](IDEAS.md). Updated 2026-12-13.

## MVP: finish now

All six MVP steps were built on the night of 2026-12-13 (see Done). Left to check in real use:
- [ ] Music levels under the voice on the first real batch (raised after the first test; not yet heard on a full video).
- [ ] Bite length: the first two came out at 17-18 s including the thinking countdown; the target is 15-30 s.

## After the MVP
- [ ] **Around 2027-01-08: measure decision 002** (quick break, lost me, later): days with a session vs 17-25 Dec, sessions under 10 minutes, Study sessions still happening, taps used. See docs/decisions/002-quick-break.md
- [ ] **Mid-January 2027: check decision 003** (format, not medium): has the language app held up past its first week, any Scroll Stack use since 17 Dec, then decide whether to rebuild around rounds. See docs/decisions/003-format-not-medium.md
- [ ] **Around 2026-12-29: assess how I actually use the app.** Time per video, comments and #video requests per video, videos finished per day. I spend a long time on each video (watch it fully, answer, ask follow-ups), so judge the feed by depth, not count.
- [ ] **2026-12-29: review the conversation window (6 turns).** Rerun `scripts/experiments/context-window.ts` and `topic-memory.ts` on two weeks of comments, DMs and Ask anyone (update the comment ids), and check decision 001 still holds.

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
- [ ] Phone fallback to Claude when the PC is down (needs an API key; low priority).

## Done
- [x] Images in direct messages and Ask anyone (camera or photos); creators read them and keep a one-line description for later context. Needs APK 3 (native image picker).
- [x] Creators reply with drawings (flow, tree, array, code, comparison) when it helps; `#draw` forces one. Rendered locally as stills.
- [x] Replies cut off by a server restart are answered at startup.
- [x] "Ask anyone" room (top of the Creators tab): general questions answered by whichever creator fits; a reply that's only a tag (`#later`) refers to the question above it.
- [x] Questions ahead of the curriculum are saved for the topic's video (`#later`, `#now`); answer videos get diagrams, code and comparisons with an automatic check; tree layout for diagrams; each question counts toward its own concept.
- [x] Videos on request: `#video` in a comment or message, `@name` to pick who answers; tag suggestions above the keyboard. GPU work by priority, voice model kept loaded between requests.
- [x] Watch history page (clock icon on Home).
- [x] Player reports errors and stalls to the PC and falls back to streaming; cut-off downloads are discarded.
- [x] Repo prepared for going public: server address and Firebase config moved to ignored local files, setup and architecture docs, checks on every push, APKs archived as releases in a private companion repo.
- [x] Android developer verification: package registered and phone authorised on a hobbyist account (2026-12-14). New phones go under Devices in the Android Developer Console.
- [x] Distribution: over-the-air updates from the PC (expo-updates; `scripts/publish-update.sh`), signed APKs for native changes (`scripts/release-apk.sh`, listed on /apk for Obtainium). Release key in ~/.config/scroll-stack, passwords in ~/.gradle/gradle.properties; both need a backup.
- [x] One identity across the app, web pages and videos: ink background, signal-lime accent, Space Grotesk text, JetBrains Mono labels, a three-bar stack logo that doubles as the loader, new app icon and splash.
- [x] App code split into components/ (T, Loader, Avatar, Button, ScreenHeader, EmptyState), feed/, screens/, lib/ and theme.ts.
- [x] A video only counts as watched when about 90% of it was actually played (skipping ahead doesn't count, checked again on the server); unfinished ones come back.
- [x] Revisit is a bookmark, like TikTok's save.
- [x] Swipe left on a video opens the creator's profile (TikTok-style: avatar, stats, Message, grid of their videos with "Just watched").
- [x] Message a creator directly: they reply in character, the message is tagged with the concept, and it feeds the understanding check and the next review like a comment does.
- [x] Profile pictures for every persona (SDXL-Turbo, local, scripts/avatars.py).
- [x] Reviews read my comments: about 20 minutes after I comment on a concept (once the replies are in), Haiku judges my understanding (solid / partial / confused, with specific gaps) and sets when it comes back (confused about a day, partial 1–3 days, solid 1–3 weeks). The next review is written to address the gaps, by a reviewer whose format re-explains (new angle, fill the gap, refute, scenario).
- [x] Mind map (Map tab): an Obsidian-style graph of all 345 concepts, clustered by track, prerequisite links, coloured by status (due, shaky, in progress, in review, mastered, knew it already, up next, not started); tap for details, what the comments showed, and videos to play.
- [x] Bottom nav like TikTok: Home, Creators, Map, Weekly (the weekly session page), Inbox.
- [x] Server starts on boot (systemd user service `scroll-stack`; database container restarts with podman-restart). Logs: media/server.log.
- [x] Writing: question/paradox hooks, explain first and name after, end on a question; per-creator pace (Rook 1.0x up to Dex/Kit 1.12x) and three favourite formats each; pinned "what happens if…" scenarios answered by the creator a day after you watch.
- [x] Bites: spot the bug, this or that, pattern cue (watched concepts only), numbers to know and work tips (tracks you've started; every claim checked by a second Haiku pass, dropped unless certain). Hosts Bea (Orpheus jess) and Moss (Chatterbox, deep Dan). A "your turn" countdown before the answer. About one bite per three videos, the rest once videos run out; 10 kept ready.
- [x] Reviews reuse the original's best visual scene (code, array, diagram, compare or fact) with the reviewer's own notes otherwise.
- [x] Music: 27 tracks (3 per creator plus 3 shared) tagged by mood; scripts pick the mood; ducked under the voice, up in gaps and the outro. Reviews and bites use the shared tracks.
- [x] Seven reviewers, one format each: Bram refute (dan), Wren new angle (leah), Pax what-if (zac), Ines fill the gap (tara), Ola connect (mia), Sage scenario (zoe), Fitz quickfire (Chatterbox, deep Leo).
- [x] App: TikTok layout (video under the top bar, never cropped), rail order creator / ♥ / 💬 / ★, double-tap = got it with a heart burst, scrub strip with relative drag and "0:32 / 1:20", "you're caught up" page, TikTok-style comments sheet (threads collapsed under "View N replies", Reply, pinned tag).
- [x] Outro pills use inline SVG icons (the 🔖 emoji rendered as 🚀).
- [x] Code scenes shrink the font for long lines so nothing is clipped.
- [x] Main videos on ElevenLabs v4 Turbo (half the credits of v4, no audible loss).
- [x] Scripts through the Message Batches API at half price; replies and chats stay real-time.
- [x] Reviews by reviewer personas, Haiku scripts, local Orpheus voices at 1.2x checked with whisper, made for concepts due within a day and shown instead of reruns. Kokoro, Qwen3-TTS and Chatterbox were tried and dropped.
- [x] Follow-ups: new material (apply, problem, pitfall, internals, compare) on concepts you liked or commented on; Haiku plans how many each deserves; up to 30% of each refill within the same budget.
- [x] Finishing a video without reacting schedules one light review a week later.

# Ideas: making the videos and the feed teach better

Written 2026-12-13, after studying three reference videos (Pilates reformer, SLAM/Roomba, "life as a video game") and the learning-science literature. Nothing here is built yet. The current videos are a fair base: this is about evolving them, not starting over.

Evidence strength is marked: **strong** (replicated many times, in reviews), **moderate** (good studies, some limits), **weak** (popular but shaky, or only indirectly relevant).

---

## 1. What the research says, and what it means for us

| Finding | Strength | Meaning for Scroll Stack |
|---|---|---|
| **Retrieval practice**: recalling something strengthens memory far more than re-watching it (Roediger & Karpicke 2006; Dunlosky et al. 2013 review rates it top). | strong | Every video should make you *produce* something, even in your head. Quiz cards are good; more retrieval inside videos is better. |
| **Spacing**: the same total time spread out beats massed study (Cepeda et al. 2006, 2008). | strong | Already in the SRS. Revisits should come back spaced, and ideally *different* (see 3.4). |
| **Interleaving** different topics helps you tell similar things apart (Rohrer & Taylor 2007; Kornell & Bjork 2008). Brand-new material benefits from a little blocking first. | strong | Interleave tracks in the feed, but cluster 2–3 videos on a concept when it's new. |
| **Pretesting / errorful generation**: guessing *before* being taught helps, even when the guess is wrong (Richland, Kornell & Kao 2009). | strong | "Predict first" moments: ask before revealing. Wrong guesses are fine and useful. |
| **Hypercorrection**: errors made with *high confidence* get corrected especially well once you see the answer (Butterfield & Metcalfe 2001). | moderate–strong | We already record confidence. Confident misses from the placement and weekly tests deserve priority "myth-bust" videos. |
| **Curiosity / information gaps**: a question you want answered opens a gap that boosts memory, even for incidental details (Loewenstein 1994; Kang et al. 2009; Gruber et al. 2014). | strong | Hooks should be questions or paradoxes, not titles. SLAM's "needs a map to locate, needs location to map" is the model. |
| **Mayer's multimedia principles**: words + pictures beat words alone; **coherence** (cut extraneous material), **signaling** (highlight what matters), **redundancy** (narration + identical on-screen text + complex graphics overloads), **segmenting**, **pre-training** (learn the parts' names first), **personalization** (conversational "you" beats formal), **voice** (a human-sounding voice beats robotic) (Mayer, *Multimedia Learning*). | strong | Keep the conversational style. Shorter captions when the visuals are busy. Consistent colour meanings. One idea per segment. |
| **Background music during explanations can hurt learning** (Moreno & Mayer 2000), and **"seductive details"** (interesting but irrelevant extras) distract (Harp & Mayer 1998). | moderate | Music yes, for mood and identity, but *duck it or drop it* during the dense part, and bring it up in the hook, transitions and outro. Jokes and stories should be *about the concept*. |
| **Expertise reversal**: guidance that helps novices gets in experts' way (Kalyuga et al. 2003). | strong | You're experienced: skip what you already know, go deep where the map says "shaky". Videos should adapt depth to mastery (the brief already includes mastery). |
| **Analogies and multiple analogies**: understanding transfers when you've seen the same structure in two different stories (Gick & Holyoak 1983; Gentner's structure mapping 1983). | strong | The case for several creators explaining one concept their own way. Make it deliberate. |
| **Contrasting cases**: two near-identical cases with different outcomes, noticed *before* the explanation, prepare you to learn (Schwartz & Bransford 1998). **Productive failure**: struggling first helps later (Kapur 2008). | moderate–strong | "Why is this query fast and that one slow?" formats. Bug hunts. |
| **Refutation**: stating a misconception, then why it seems right, then why it's wrong, changes beliefs better than just teaching the right idea (Tippett 2010 review). | moderate–strong | A myth-bust format. |
| **Self-explanation** and **learning by teaching** (the protégé effect) both deepen understanding (Chi et al. 1994; Fiorella & Mayer 2013). | strong / moderate | "Explain it back" in comments; teach-a-confused-creator in the weekly chat. |
| **Concrete examples first, then fade to abstract** ("concreteness fading", Fyfe et al. 2014). Worked examples beat problem-solving for novices (Sweller; Renkl). | moderate–strong | Story → diagram → code/formula, within a video or across a short series. |
| **Narratives are remembered better** than expository text (Graesser et al.; Willingham 2004). | moderate | Story-driven creators are right. Each video needs a protagonist and a problem, even a tiny one. |
| **Self-reference effect**: information tied to yourself is remembered better (Rogers et al. 1977). | strong | Examples from *your* stack and work. Creators remembering *your* questions. |
| **Playback speed**: watching at 1.5× costs little; 2× costs some comprehension; re-watching at speed can beat one slow watch (Murphy et al. 2022). | moderate | Hold-for-2× is fine. Faster default narration is fine, within limits. |
| **Humour** helps attention and liking when it's related to the content; unrelated humour distracts (Banas et al. 2011 review). | moderate | Jokes must carry the concept (the Pilates video does this). |
| **Goal-gradient**: effort rises as a goal nears (Kivetz et al. 2006). | moderate | Show progress toward unlocking the next node on the map. |
| **Sleep consolidates the day's learning** (Diekelmann & Born 2010). | strong (the effect), weak (as a design lever) | Maybe: evening sessions lean toward that day's concepts. Low priority. |
| **Zeigarnik effect** (unfinished tasks are remembered better) | weak (replications are mixed) | Don't rely on it. Cliffhangers still work through curiosity (above), not Zeigarnik. |
| **"Learning styles"** (visual vs auditory learners) | weak (debunked) | Never adapt to a "style". Adapt to *measured results* (see 3.6). |

---

## 2. What the three reference videos do, in those terms

- **Pilates**: an *invention chain*: each problem → fix → new problem. That's curiosity, productive failure, and narrative in 60 seconds. Humour carries the content. Fast, dense rhythm.
- **SLAM**: a *paradox hook*; tries the obvious approach and shows it fail; *pre-training* (pose, landmark) on a toy world; one *persistent visual* with consistent colour meanings (signaling); a physical analogy that is the maths; names given *after* understanding; scales back up; ends on limits and the opening question.
- **Video game**: one *sustained metaphor*, second person (personalization), confident and cheeky, rhythm through pauses, minimal visuals (coherence).

Common to all three: **one continuous visual world per video**, **a question driving everything**, and **every sentence moves the idea forward**.

---

## 3. Ideas

### 3.1 New video formats (each creator owns some; none owns all)

1. **Predict first.** The video pauses on a question with 2–3 options ("the robot sees the dock again: what moves?"). You tap a guess, then it continues. *Pretesting, curiosity, generation.* Needs an in-app pause point (the script marks it, the app shows the options, playback resumes on tap).
2. **Invent it** (Pilates). "You store users in a JSON file. But two requests write at once… so you add a lock. But now reads wait… so…" → you've invented a database. Great for *why does X exist*: databases, Kubernetes, OAuth, message queues.
3. **Toy world** (SLAM). Shrink a real problem to 8 steps and 2 landmarks with real numbers, solve it there, then zoom back out.
4. **Sustained metaphor** (video game). One metaphor carried all the way through, second person.
5. **Myth bust.** "Indexes always make queries faster." Why it feels true, the case where it's false, the real rule. *Refutation, hypercorrection.* Feed these with your confident wrong answers.
6. **Spot the difference.** Two near-identical queries/configs/functions, one fast or safe, the other not. A beat to look before the answer. *Contrasting cases.*
7. **Bug hunt / what breaks?** Show working code or architecture; "this goes down at 3am, find it". *Productive failure.* Rook and Vex own this.
8. **Second take / stitch.** Another creator re-explains a concept you just saw with a different analogy, opening with a clip of the first ("Tess said MVCC keeps old versions. Here's what that looks like from the disk's side."). *Multiple analogies, transfer.* Very native to the TikTok format.
9. **Real incident replay.** A public postmortem (a major cloud outage, a famous data loss) told as a story, then the concept behind it. *Narrative, relevance.*
10. **Numbers you should feel.** Latency, sizes and costs turned into physical scale ("if an L1 cache hit is one second, a disk seek is…").
11. **Interview clock** (patterns). A problem on screen, a 20-second "think" countdown, then the pattern. *Retrieval, interview realism.*
12. **Series with cliffhanger.** A three-part arc; part 2 shows up a few videos later, not immediately. *Curiosity, spacing.*
13. **History / lore.** Why a design is the way it is (why TCP has a 3-way handshake, why Unix has `fork`). Narrative, plus it gives the feed variety and surprise.

### 3.2 Inside every video

- **Hook in the first 2 seconds is a question, paradox or surprising claim**, not a title card.
- **One idea per video.** Everything else is cut (coherence).
- **Explain, then name.** The name lands after the idea is clear ("…this is called a loop closure").
- **One evolving picture** instead of slides that reset: the same diagram gains pieces, moves, gets corrected. The biggest visual upgrade.
- **A shared visual vocabulary across the whole app**: e.g. memory always blue, disk always amber, network always violet, "error" always red, in every creator's videos. Each creator keeps its own look; the *meanings* are shared. Signaling across videos builds schemas.
- **Captions vary with load**: full phrases when the screen is simple, keywords only when the diagram is busy (redundancy principle). Plus a per-creator caption style.
- **Music with intent**: each creator has a sonic identity. Up in the hook, transitions and outro; ducked under dense explanation; a small sound for the "aha" moment.
- **End on retrieval, not summary**: the last line is a question to answer in your head. The quiz card days later asks it for real.
- **Seamless loop**: the end flows back into the start, so a second watch feels natural (and is itself a spaced re-exposure).
- **Pace per creator**, faster on average than now (now ≈120 words/min; the references run 185–250).

### 3.3 The feed

- **Interleave across tracks, cluster new concepts**: a new concept gets 2–3 videos close together (intro, then a second creator's take), then it's interleaved with reviews.
- **Pretest cards before a new arc**: "before Tess starts on indexes: which of these is faster?" Being wrong is the point.
- **Confident errors first**: hypercorrection priority for concepts you were *sure* about and got wrong.
- **Progress you can feel**: a small "2 videos to unlock Kubernetes" or map peek. Soft progress, **no streak guilt**: it must not feel like a chore.
- **Pleasant surprises**: occasional lore videos, milestone videos when a node unlocks ("you just unlocked consensus: here's why that's a big deal").

### 3.4 Revisits that aren't reruns

Right now a "revisit" re-shows the same video. Better:
- **A second take from a different creator** (multiple analogies), or
- **A 20-second speed-run recap** with one retrieval question, or
- **A myth-bust or spot-the-difference** on the same concept.

Same spacing, but each return is new and harder: *desirable difficulty* instead of boredom.

### 3.5 Creators as a cast

- **Callbacks**: creators reference each other's videos ("remember Tess's MVCC video?"). Links the graph in your head (elaboration).
- **Recurring worlds and characters**: Juno's robot, Dex's game character, Rook's on-call pager. A familiar world means less to learn each time (pre-training).
- **Occasional disagreements**: Mara vs Rook on microservices. Conflict holds attention and teaches trade-offs.
- **Creators remember you**: "you asked about VACUUM last week, here's the follow-up". *Self-reference.* Comments already hold this.
- **Your stack in the examples**: Node, Postgres and the things you actually build at work. Optionally, examples drawn from your own repos (with your OK).

### 3.6 Let the system learn what works for you

Track, per format and per creator, your quiz accuracy days later, likes, saves, completion and rewatches. Shift the mix toward what *actually* produces retention for you (a simple bandit). This is measuring results, not guessing a "learning style", and it's possible precisely because this app is for one person.

### 3.7 Weekly session

- **Teach a confused creator**: the chat plays a creator who misunderstood something; you explain it. *Protégé effect, self-explanation.*
- **Explain-it-back in comments**: the pinned question becomes "explain this in one sentence"; the creator replies with a grade and a nudge.

---

## 4. Guardrails

- Never so dense that pausing becomes necessary; segment instead.
- Humour and stories must carry the concept, never sit beside it.
- Music never competes with the key sentence.
- No guilt mechanics (streak loss, red badges for missed days).
- Don't flatten the creators: formats are shared tools, but each creator has its own voice, look, pace and favourite formats.

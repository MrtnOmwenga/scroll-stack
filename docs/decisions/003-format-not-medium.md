# 003: The problem is the shape of the effort, not the medium

**Status:** open, December 2026. A finding to test, not a change yet. Nothing is built until it's checked in
mid-January 2027. **Follows:** [002](002-quick-break.md).

## Context

Quick break ([002](002-quick-break.md)) shipped on 24 December. In the five days after it, the app recorded no
watches, no "lost me" taps, no comments and no messages. That is a holiday week and too short to judge, but it raised
a bigger question: is a short-video feed the wrong medium for learning this material?

Two things made the question sharper.

- **TikTok itself.** The idea came from educational videos in my TikTok feed: turn the time I already spend
  scrolling into learning. But even on TikTok, after several educational videos in a row I get tired and leave or look
  for something else. Buying into the idea is easy. Staying is the problem, and the more I noticed how intensive each
  session was, the higher the barrier to opening the app got.
- **A second app that did stick.** In the same week I built a small companion app for a language course I was already
  following (not public). It has the same aim, to make starting a study session easy, and I've used it more each day.

## What the research says

Short and selective. Most of these studies are small or measure engagement rather than learning.

- **Video teaches about as well as text.** A review of randomised trials found video helps, mostly alongside other
  teaching ([Noetel et al. 2021](https://behavioralscientist.org/should-video-lectures-be-the-new-normal-in-higher-ed/));
  some studies find reading better for deep learning because it takes more active effort
  ([Waterloo](https://uwaterloo.ca/memory-attention-cognition-lab/sites/default/files/uploads/documents/stl26.pdf)).
- **Short videos raise engagement and satisfaction**; better retention is mixed and mostly self-reported
  ([INTED 2026](https://library.iated.org/view/MCKEOWN2026DES),
  [review](https://arxiv.org/pdf/2608.06932)).
- **Clear explanations can teach almost nothing.** Students who watched a clear explainer scored no better and grew
  more confident in their misconceptions; a video that voiced and worked through misconceptions did much better
  ([Muller, Scientific American](https://www.scientificamerican.com/article/how-youtube-star-derek-muller-of-veritasium-is-challenging-scientific/)).
  Watching feels like learning; the learning was in the questions.
- **Testing yourself and spacing it out** are among the most reliable techniques, in any medium
  ([review](https://pmc.ncbi.nlm.nih.gov/articles/PMC10950551),
  [Carpenter, Pan & Butler 2022](https://www.nature.com/articles/s44159-022-00089-1)).
- **Expected effort is a main reason people don't start a task**
  ([neuro-computational account of procrastination](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9513091/)).
- **A small, steady habit beats volume**, and people who binge are more likely to quit (Duolingo's own data,
  [streaks](https://blog.duolingo.com/how-duolingo-streak-builds-habit)).
- **Self-paced courses rarely get finished:** 52% of people who signed up for a Harvard or MIT online course never
  opened it ([Reich & Ruipérez-Valiente 2019](https://webs.um.es/jruiperez/papers/journals/2019_Science_MOOCPivot_postprint.pdf)).

## The comparison

| | Scroll Stack | The language app |
|---|---|---|
| First days | 13-16 Dec: 14 sessions of 15-75 minutes | 25-29 Dec: 13 sessions of 3-66 minutes |
| After that | Unopened since 17 December | Cards answered per day: 20, 16, 40, 60, 109 |
| Unit of work | One video, then whatever I choose to ask | A round of about 5 cards, about 6 minutes |
| Who makes the effort | I do: think of a question, write it, read the reply | The app does: it asks, I answer |
| Where it ends | Nowhere; it's a feed | After each round, with the time shown up front |
| Effort when tired | The same | It slows new material when accuracy drops below 80% |
| Starting point | New: 345 concepts, no finish line | A course I was already following, with a clear level to finish |

Scroll Stack also looked like a success for its first four days, so the language app's numbers are partly novelty
until they hold up longer.

## Finding

The medium wasn't the core problem. Video worked for meeting an idea. Two things failed:

1. **The learning was open-ended effort I had to start myself.** It only happened if I came up with questions, and its
   size was unknown before I began. The language app hands me a fixed, small amount of effort (answer five cards)
   that is also the kind with the best evidence behind it.
2. **The format promised rest and asked for work.** A feed says "relax, scroll"; every video said "study". Quick break
   changed what the feed showed, not what the format promised, which may be why it didn't help. The language app
   promises a little study and delivers exactly that.

A third factor is outside the design: the language app continues a habit and a course I already had, with a finish
line. Scroll Stack had to create the habit and the goal from nothing.

## What it would mean, if it holds

- The main unit becomes a round like the language app's: about 5 cards on concepts I've met, about 5 minutes, then
  "next round" or "done".
- Videos become the new-material step inside a round, not an endless feed.
- Questions, `#video` and drawings stay, as optional depth, not where the learning happens.
- Most of this exists already: quiz cards, spaced repetition, the concept map.

## Decision

Nothing changes yet. I'll make a conscious effort to keep using the language app and see whether it holds past the
novelty phase.

## To check in mid-January 2027

- **The language app:** sessions per day and cards per day, compared with its first week. Is it still rising, flat,
  or dropping the way Scroll Stack did after day four?
- **Scroll Stack:** any use at all since 17 December, as part of the [002](002-quick-break.md) check.
- **Then decide:** rebuild Scroll Stack around rounds, leave it as it is, or set CS aside while the language course is
  the priority. Any of those is a fine answer.

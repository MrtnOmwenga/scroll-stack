# 001: Topic memory instead of chat history

**Status:** accepted, December 2026. **Code:** `server/src/memory.ts`.

## Context

Creators answer the viewer in three places: comment threads under a video, direct messages with one creator, and
"Ask anyone", a group chat where the best-fitting creator answers. Each reply is one model call (Opus at low effort
for text replies, Haiku for answer videos), so everything the creator should know has to be in that prompt.

Before this change, each place sent a slice of raw history:

| Where | Context sent |
|---|---|
| Comments | Every comment on the video, from every thread, unlimited |
| Direct messages | The last 20 messages with that creator |
| Ask anyone | The last 16 messages in the room |

There was no summarisation. Only answer videos saw the viewer's history with the topic.

The problem is a mismatch of shapes. Conversations hop between topics, but learning in this app is organised by
topic: every concept has a mastery level, a review schedule and an assessment of how well the viewer understands
it. A chronological window of one conversation is mostly about other topics, and it can't see what was said about
the same topic somewhere else.

## Options

1. **Full history.** Simple, but grows without bound and is mostly irrelevant to the question.
2. **Rolling window.** Bounded, but blind to anything outside it, including the same topic in another thread.
3. **Rolling window plus a running summary per conversation.** The common chatbot answer. It compresses the same
   mixed-topic history, and needs an extra model call to keep each summary current.
4. **Short window plus topic memory.** Every question is already tagged with its concept before the reply is
   written (`parked.ts`), so the context can be assembled by topic: the last few turns for conversational
   continuity, and, for the question's concept, the viewer's earlier questions anywhere with the reply each got,
   the takeaways of videos they've watched on it, and the existing understanding assessment (level, summary, gaps).

Option 4 needs no new summaries: the per-topic summary already exists (`concept_understanding`, maintained from the
viewer's questions by `understanding.ts`), and it's better scoped than a summary of any one chat.

## Measurements

The data is small: 14 comments by the viewer across 4 videos, and 1 direct message. The results below are
directional, not significant. The experiments cost $0.76.

**How far back do references reach?** Reading each comment and noting the oldest earlier message it depends on: at
most 3 messages back (a `#later` reply pointing at a question three turns up), usually 1 or 2. The references that
reached further all pointed to **other threads**: "the root had 300" and "looking for 452" refer to an example given
under a different video. No window over one conversation can include those.

**Window size.** Ten real follow-up comments were replayed with windows of 2, 4 and 6 turns and the whole thread,
and Opus judged the four replies blind (scores 1-5):

| Window | Mean score |
|---|---|
| 2 | 3.4 |
| 4 | 4.1 |
| 6 | 3.9 |
| Whole thread | 3.7 |

Three of the comments had only two earlier messages, so all four windows received *identical* input, yet their
scores ranged from 2 to 5. That's the noise floor (generation plus judging), and it's wider than any gap in the
table. No reply misunderstood what the viewer was referring to, even with a window of 2.

**Topic memory against the old context.** The three comments that referred to other threads were answered with the
old context and with window plus topic memory (memory limited to what existed at the time), twice each, and judged
blind on how well the reply built on what the viewer had already been told:

| Comment | Old context | Topic memory |
|---|---|---|
| 38 | 2 wins | 0 |
| 41 | 0 | 2 wins |
| 43 | 2 wins | 0 |

The paired replies were nearly identical. The judge's reasons for 38 and 43 were wording differences unrelated to
memory. For 41, both topic-memory replies used the earlier example's actual root ("300 | 600") to correct the
viewer's "root 300" slip, which the old context couldn't see. Comment 38 exposed a limit: it mixes binary trees and
B-trees, but carries one concept tag, so it only gets one topic's memory.

## Decision

Option 4, with a window of **6 turns**:

- 6 covers the farthest observed in-conversation reference (3) with a 2x margin, for about 800 tokens.
- Comment threads keep their opening comment even when it falls outside the window, since it's often the pinned
  question the thread is answering.
- Topic memory is capped: the 6 most recent earlier questions on the concept (240 characters each, with the reply),
  the 4 most recent watched videos' takeaways, and the assessment. Messages that are only tags are skipped.
- The topic tagger sees the thread a comment replies in, so a short follow-up ("a simpler example would help?") is
  filed under the thread's topic, not the video's.

The quality evidence doesn't separate the options. The decision rests on what the evidence does show: references
inside a conversation are short-range; the long-range ones cross conversations, where only topic memory can reach;
and it costs about the same as before while staying bounded as threads grow.

## Consequences

- Replies can build on explanations from anywhere in the app, and on the assessed gaps, without a summary step.
- Prompt size is bounded on every surface; the old comment context grew with every comment on the video.
- A question spanning two topics gets only one topic's memory.
- Memory quality depends on concept tagging. A wrong tag brings the wrong memory.

## Revisit

When there are about 100 follow-up questions, rerun both experiments (`scripts/experiments/context-window.ts` and
`scripts/experiments/topic-memory.ts`; the comment ids in them are this dataset's), and use identical-input pairs
to measure the noise floor again. Also try memory
from the two most likely concepts for questions that span topics.

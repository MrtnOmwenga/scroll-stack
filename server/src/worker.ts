// Background worker inside the server process: keeps the feed stocked and sends reminders.
//
// Never run out:
//   rate   = videos finished per day, 7-day average (8/day until there's history),
//            capped at 1.25x what the remaining voice credits allow per day until the quota resets
//   target = 3 days of videos at that rate (min 6)
//   Nightly at 03:00 the buffer is topped up to target. If unwatched videos drop under one day's worth
//   (or the feed asks via kick()), a refill starts right away. One video is produced at a time.
// Limits: stops when the ElevenLabs quota or either monthly spend cap is nearly used up, and says so once.
// Reviews: every tick, concepts due within a day get a review video (see video/review.ts).
// Reminders: revisit nudge at 18:00 when 3+ concepts are due; weekly session reminder Saturday 10:00.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { sql } from "./db/index.ts";
import { MEDIA } from "./paths.ts";
import { notify } from "./push.ts";
import { planNext } from "./video/plan.ts";
import { type Angle, nextFollowUps } from "./video/angles.ts";
import { produce } from "./video/produce.ts";
import { makeBites } from "./video/bites.ts";
import { assessPending } from "./understanding.ts";
import { makeReviews } from "./video/review.ts";
import { processRequests, resumeRequests } from "./video/requests.ts";
import { resumeReplies } from "./resume.ts";
import { writeScripts } from "./video/write.ts";
import type { Script, VideoType } from "./video/schema.ts";
import { voiceQuota } from "./video/voice.ts";
import { BudgetExceeded, CAPS, spentThisMonth } from "./llm.ts";

// ElevenLabs credits per video, measured: about 270 with eleven_v4_turbo (0.22 credits per character); 350 leaves margin
const CHARS_PER_VIDEO = 350;
const FOLLOWUP_SHARE = 0.3;
type Item = { conceptId: string; type: VideoType; angle?: Angle };
let running = false;
let log: (msg: string) => void = console.log;

export async function stockStatus() {
  const [{ rate }] = await sql`
    SELECT coalesce(count(*) FILTER (WHERE w.completed) / 7.0, 0)::float AS rate
    FROM watch_events w JOIN videos v ON v.id = w.video_id
    WHERE w.at > now() - interval '7 days' AND v.type NOT IN ('review', 'bite', 'answer')`;
  const [{ unwatched }] = await sql`
    SELECT count(*)::int AS unwatched FROM videos v WHERE v.status = 'ready' AND v.type NOT IN ('review', 'bite', 'answer')
      AND NOT EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id AND w.completed)`;
  // pace voice credits over the month: never plan for more per day than the quota can sustain (with some slack)
  const q = await voiceQuota().catch(() => null);
  let sustainable = Infinity;
  if (q?.resetAt) {
    const daysLeft = Math.max(1, (q.resetAt.getTime() - Date.now()) / 86400e3);
    sustainable = (q.limit - q.used) / CHARS_PER_VIDEO / daysLeft;
  }
  const perDay = Math.max(1, Math.min(rate > 0 ? Math.max(rate, 3) : 8, sustainable * 1.25));
  return { perDay, sustainable, unwatched, target: Math.max(6, Math.ceil(perDay * 3)), lowWater: Math.ceil(perDay) };
}

async function onceFlag(key: string) {
  // returns true the first time a key is seen today (dedupes warnings and reminders)
  const [r] = await sql`SELECT 1 FROM notifications WHERE kind = 'system' AND body = ${key} AND created_at > now() - interval '20 hours'`;
  return !r;
}

// While this file exists, no new videos are made (e.g. while prompts are being reworked). Reviews still run.
const HOLD = join(MEDIA, "hold-generation");

export async function refill(reason: string) {
  if (running || existsSync(HOLD)) return;
  running = true;
  try {
    // wait for the placement quiz: before it, the planner would only know to start from the very basics
    const [placed] = await sql`SELECT 1 FROM quiz_sessions WHERE kind = 'placement' AND finished_at IS NOT NULL LIMIT 1`;
    if (!placed) return;
    const s = await stockStatus();
    let need = s.target - s.unwatched;
    // "#now" pulled a concept forward: make room for it (and its missing prerequisites) even with a full feed
    const [{ pulls }] = await sql`SELECT count(*)::int AS pulls FROM concept_pulls`;
    if (pulls) need = Math.max(need, Math.min(3, pulls * 2));
    if (need <= 0) return;
    const q = await voiceQuota().catch(() => null);
    if (q) {
      const affordable = Math.floor((q.limit - q.used) / CHARS_PER_VIDEO);
      if (affordable < need) {
        if (affordable <= 0 && (await onceFlag("voice-quota"))) {
          await notify({ kind: "system", title: "Out of voice credits", body: "voice-quota" });
        }
        need = Math.max(0, affordable);
      }
    }
    for (const prov of ["anthropic", "elevenlabs"] as const) {
      if ((await spentThisMonth(prov)) >= CAPS[prov] * 0.97) {
        if (await onceFlag(`cap-${prov}`)) await notify({ kind: "system", title: `Monthly ${prov} budget reached`, body: `cap-${prov}` });
        return;
      }
    }
    // up to 30% follow-ups on concepts you've already met; new concepts get the rest,
    // and follow-ups fill whatever new concepts can't (e.g. near the end of the curriculum)
    const follow = await nextFollowUps(Math.floor(need * FOLLOWUP_SHARE), log);
    const fresh = await planNext(need - follow.length);
    if (fresh.length + follow.length < need) follow.push(...(await nextFollowUps(need - fresh.length, log)).filter((f) => !follow.some((g) => g.angle.id === f.angle.id)));
    const plan: Item[] = [
      ...fresh.map((p) => ({ conceptId: p.conceptId, type: p.type })),
      ...follow.slice(0, need - fresh.length).map((f) => ({ conceptId: f.conceptId, type: "followup" as const, angle: f.angle })),
    ];
    log(`[worker] ${reason}: ${s.unwatched} unwatched, target ${s.target}, making ${plan.length} (${plan.length - fresh.length} follow-ups)`);
    // Scripts go through the batch API at half price. When the feed is already empty, the first one
    // is written in real time so there's something new within minutes.
    const urgent = s.unwatched === 0 ? plan.slice(0, 1) : [];
    const batched = plan.slice(urgent.length);
    for (const p of urgent) await make(p);
    if (batched.length >= 3) {
      const scripts = await writeScripts(batched, log);
      for (const [i, p] of batched.entries()) if (scripts[i] && !(await make(p, scripts[i]!))) break;
    } else {
      for (const p of batched) if (!(await make(p))) break;
    }
  } finally {
    running = false;
  }
}

/** Produce one video; false means stop this refill (budget reached). */
async function make(p: Item, script?: Script) {
  try {
    await produce(p.conceptId, p.type, log, script, p.angle);
    return true;
  } catch (e) {
    log(`[worker] ${p.conceptId} failed: ${e}`);
    return !(e instanceof BudgetExceeded);
  }
}

/** Make reviews for concepts coming due, then top up bites (local voices, so only the Haiku scripts cost anything). */
export async function reviews(reason: string) {
  if (running) return;
  running = true; // before any await, so a refill can't start in between
  try {
    if ((await spentThisMonth("anthropic")) >= CAPS.anthropic * 0.97) return;
    try {
      const n = await makeReviews(12, log);
      if (n) log(`[worker] ${reason}: ${n} reviews ready`);
    } catch (e) {
      log(`[worker] reviews failed: ${e}`);
    }
    try {
      const n = await makeBites(4, log);
      if (n) log(`[worker] ${reason}: ${n} bites ready`);
    } catch (e) {
      log(`[worker] bites failed: ${e}`);
    }
  } finally {
    running = false;
  }
}

/** Ask for a refill if stock is under the low-water mark (cheap to call often). */
export function kick(reason: string) {
  stockStatus()
    .then((s) => (s.unwatched < s.lowWater ? refill(reason) : undefined))
    .catch((e) => log(`[worker] kick failed: ${e}`));
}

/** A day after you watch a video with a pinned "what happens if…", its creator answers it in the thread. */
async function pinnedAnswers() {
  const rows = await sql`
    SELECT v.id, v.persona_id, p.name, v.script->>'pinned_answer' AS answer, pc.id AS pinned_id
    FROM videos v
    JOIN personas p ON p.id = v.persona_id
    JOIN comments pc ON pc.video_id = v.id AND pc.parent_id IS NULL AND pc.author = v.persona_id
    WHERE coalesce(v.script->>'pinned_answer', '') <> ''
      AND EXISTS (SELECT 1 FROM watch_events w WHERE w.video_id = v.id AND w.completed AND w.at < now() - interval '20 hours')
      AND NOT EXISTS (SELECT 1 FROM comments r WHERE r.parent_id = pc.id AND r.author = v.persona_id)`;
  for (const r of rows) {
    const [c] = await sql`INSERT INTO comments (video_id, parent_id, author, body) VALUES (${r.id}, ${r.pinned_id}, ${r.persona_id}, ${r.answer}) RETURNING id`;
    await notify({ kind: "reply", title: `${r.name} answered the pinned question`, body: r.answer.slice(0, 140), videoId: r.id, commentId: c.id });
  }
}

async function reminders(now: Date) {
  const h = now.getHours();
  if (h === 18) {
    const [{ n }] = await sql`
      SELECT count(*)::int AS n FROM review_schedule rs
      WHERE rs.due_at <= now() AND EXISTS (SELECT 1 FROM videos v JOIN reactions r ON r.video_id = v.id WHERE v.concept_id = rs.concept_id AND r.saved)`;
    if (n >= 3 && (await onceFlag("revisit"))) {
      await sql`INSERT INTO notifications (kind, title, body) VALUES ('system', 'dedupe', 'revisit')`;
      await notify({ kind: "revisit", title: `${n} saved videos are due for a refresh`, body: "They'll show up in your feed now." });
    }
  }
  if (now.getDay() === 6 && h === 10 && (await onceFlag("weekly"))) {
    await sql`INSERT INTO notifications (kind, title, body) VALUES ('system', 'dedupe', 'weekly')`;
    await notify({ kind: "weekly", title: "Weekly session time", body: "Sit down at your computer: quick test on this week's videos, then a chat." });
  }
}

export function startWorker(logger: (msg: string) => void) {
  log = logger;
  let lastNightly = "";
  // A tick can outlast the 10-minute interval (Haiku calls, renders); never run two at once, or the same
  // pinned answer or assessment could be written twice.
  let ticking = false;
  const tick = async () => {
    if (ticking) return;
    ticking = true;
    const now = new Date();
    try {
      const day = now.toDateString();
      if (now.getHours() === 3 && lastNightly !== day) {
        lastNightly = day;
        // can take hours (batch scripts, renders): runs alongside the ticks, which skip video work meanwhile
        refill("nightly").catch((e) => log(`[worker] nightly refill failed: ${e}`));
      }
      await processRequests(log); // anything asked for that slipped through (normally made straight away)
      await assessPending(log); // comments -> understanding -> review timing, before reviews are made
      await reviews(now.getHours() === 3 ? "nightly" : "tick");
      await reminders(now);
      await pinnedAnswers();
      kick("tick");
    } catch (e) {
      log(`[worker] tick failed: ${e}`);
    } finally {
      ticking = false;
    }
  };
  resumeRequests(log).catch((e) => log(`[requests] resume failed: ${e}`));
  resumeReplies(log).catch((e) => log(`[resume] failed: ${e}`));
  setInterval(tick, 10 * 60 * 1000); // every 10 minutes
  setTimeout(tick, 30 * 1000);
}

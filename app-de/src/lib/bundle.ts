// The offline bundle: about two weeks of learning kept on the phone, for when the PC is off (power cuts) or the phone
// can't reach it. Made by the PC (server/src/de/bundle.ts): the steps not done yet in course order, review rounds made
// ahead, the word list, the media list and the answer checker's prompt.
//   bundle.json        the last bundle
//   bundle-state.json  when it came, which of its rounds were done here since, and what the last round was
//   key.json           the API key for direct checks (from the PC's /api/de/phone-key; never in git or the bundle)
// It's refreshed whenever the PC answers (app start, back in the app, after a round), at most every SYNC_HOURS, and
// only once the outbox is empty: otherwise the new bundle wouldn't know about the rounds done offline yet.
import { File, Paths } from "expo-file-system";
import { api, PcError } from "./api";
import { claudeCheck, type CheckConfig, type CheckInput } from "./claude";
import { download, missing } from "./media";
import { pcDown, reachable, setPcDown } from "./net";
import { flush, pendingCount, saveWords } from "./offline";
import type { Home, Mode, Round, StepInfo, Verdict, Word } from "./types";

export type BundleRound = Round & { needs?: string; dueAt?: string };
export type Bundle = {
  version: string; generatedAt: string; days: number;
  steps: BundleRound[]; reviews: BundleRound[]; words: Word[]; media: { path: string; size: number }[];
  check: CheckConfig; home: Home;
};
type State = { syncedAt: number; version: string; done: string[]; last?: "new" | "review" };

const SYNC_HOURS = 2;
const bundleFile = new File(Paths.document, "bundle.json");
const stateFile = new File(Paths.document, "bundle-state.json");
const keyFile = new File(Paths.document, "key.json");

const readJson = <T,>(f: File, fallback: T): T => {
  try { return f.exists ? (JSON.parse(f.textSync()) as T) : fallback; } catch { return fallback; }
};
const writeJson = (f: File, v: unknown) => { try { f.write(JSON.stringify(v)); } catch {} };

let cache: Bundle | null | undefined;
const bundle = () => (cache === undefined ? (cache = readJson<Bundle | null>(bundleFile, null)) : cache);
const state = () => readJson<State>(stateFile, { syncedAt: 0, version: "", done: [] });

const listeners = new Set<() => void>();
export function onBundleChange(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
const changed = () => listeners.forEach((l) => l());

/** A round is finished (from the bundle or not): the bundle won't serve it again. */
export function markDone(r: Round) {
  const s = state();
  if (!s.done.includes(r.id)) s.done.push(r.id);
  if (r.kind === "new" || r.kind === "review") s.last = r.kind;
  writeJson(stateFile, s);
  changed();
}

function left() {
  const b = bundle();
  const s = state();
  const done = new Set(s.done);
  const steps = b ? b.steps.filter((r) => !done.has(r.id)) : [];
  const reviews = b ? b.reviews.filter((r) => !done.has(r.id) && (!r.needs || done.has(r.needs))) : [];
  const now = Date.now();
  const due = reviews.filter((r) => !r.dueAt || Date.parse(r.dueAt) <= now);
  return { b, s, done, steps, reviews, due };
}

/** For the home screen: what the bundle still holds and how old it is. */
export function bundleStatus() {
  const { b, s, steps, reviews } = left();
  return b ? { steps: steps.length, reviews: reviews.length, syncedAt: s.syncedAt || Date.parse(b.generatedAt),
    mediaMissing: missing(b.media).length } : null;
}

const stub = (reason: string): Round["status"] => ({ newToday: 0, reviewToday: 0, newAccuracy: null, due: 0, reason,
  position: { unit: null, title: null, done: 0, total: 0 } });

/** The next round from the bundle, the way the PC's mix would roughly pick it: "new" = the next step, "review" =
 *  the next due review round (or one not due yet when none is), "normal" = new and review take turns. */
export function offlineRound(mode: Mode): Round | null {
  const { b, s, steps, reviews, due } = left();
  if (!b) return null;
  const review = due[0] ?? reviews[0];
  const pick = mode === "review" ? review
    : mode === "new" || mode === "more" ? steps[0] ?? review
    : s.last === "new" && due.length ? due[0] : steps[0] ?? review;
  if (!pick) return { id: `done-${Date.now()}`, kind: "done", title: "Alles erledigt", cards: [], status: stub("offline bundle: nothing left"), offline: true };
  const { needs: _n, dueAt: _d, ...round } = pick;
  return { ...round, offline: true };
}

/** The home screen without the PC: the snapshot from the bundle, moved on by what was done here since. */
export function offlineHome(): Home | null {
  const { b, done, steps, due } = left();
  if (!b) return null;
  const next: StepInfo | null = steps[0]?.step ?? null;
  const dueCards = due.reduce((n, r) => n + r.cards.length, 0);
  // the way to A2: count the steps done here into their sections
  let syllabus = b.home.syllabus;
  const doneSteps = b.steps.filter((r) => done.has(r.id) && r.step);
  if (syllabus && doneSteps.length) {
    let sum = 0;
    let count = 0;
    syllabus = { ...syllabus, lessons: syllabus.lessons.map((l) => ({ ...l, sections: l.sections.map((sec) => {
      const extra = doneSteps.filter((r) => r.step!.lesson === l.lesson && r.step!.section === sec.id).length;
      const d = Math.min(sec.total, sec.done + extra);
      sum += sec.total ? d / sec.total : 0;
      count++;
      return { ...sec, done: d, state: sec.total > 0 && d >= sec.total ? "done" as const : sec.state };
    }) })) };
    syllabus.percent = count ? Math.round((sum / count) * 100) : syllabus.percent;
  }
  return {
    ...b.home,
    recommend: next && !(state().last === "new" && due.length) ? "new" : "review",
    reason: "offline bundle",
    next, after: steps[1]?.step ?? null,
    reviews: { due: dueCards, minutes: due[0]?.minutes ?? 0 },
    syllabus,
    sectionMinutes: next ? steps.filter((r) => r.step?.lesson === next.lesson && r.step.section === next.section)
      .reduce((m, r) => m + (r.minutes ?? 0), 0) : 0,
  };
}

/** Home from the PC, or from the bundle when the PC doesn't answer within ~4 s. */
export async function homeData(): Promise<{ home: Home | null; offline: boolean }> {
  try {
    if (pcDown() && !(await reachable())) throw new Error("PC off"); // known off: one 4 s ping, not a 6 s wait
    return { home: await api.home(), offline: false };
  } catch {
    return { home: offlineHome(), offline: true }; // also when the PC answers with an error: better than nothing
  }
}

let syncing: Promise<void> | null = null;
/** Fetch a fresh bundle (and the media it needs, and the key once) if the PC is there. Never throws. */
export function syncBundle(force = false): Promise<void> {
  if (syncing) return syncing;
  syncing = (async () => {
    const s = state();
    const fresh = Date.now() - s.syncedAt < SYNC_HOURS * 3600_000;
    if (fresh && !force && bundle()) {
      // the bundle is recent; just finish any media download a cut connection interrupted
      if (bundle()!.media.length && missing(bundle()!.media).length && await reachable()) await download(bundle()!.media);
      return;
    }
    if (!(await reachable())) return;
    await flush();
    if (pendingCount() > 0) return; // offline answers not all on the PC yet: keep this bundle and its progress
    try {
      const b = await api.bundle<Bundle>();
      writeJson(bundleFile, b);
      cache = b;
      writeJson(stateFile, { syncedAt: Date.now(), version: b.version, done: [], last: s.last } satisfies State);
      if (b.words.length) saveWords(b.words);
      changed();
    } catch {
      return;
    }
    if (!readJson<{ key?: string } | null>(keyFile, null)?.key)
      await api.phoneKey().then((k) => { if (k.key) writeJson(keyFile, { key: k.key, savedAt: Date.now() }); }).catch(() => {});
    await download(bundle()!.media);
    changed();
  })().catch(() => {}).finally(() => { syncing = null; });
  return syncing;
}

/** A typed answer checked by Claude directly (no PC): needs the key, the bundle's checker and internet. The cost is
 *  sent to the PC later (outbox), so the monthly budget still counts it. */
async function checkDirect(o: CheckInput): Promise<Verdict> {
  const cfg = bundle()?.check;
  const key = readJson<{ key?: string } | null>(keyFile, null)?.key;
  if (!cfg || !key || !cfg.allowed) throw new Error("no direct check possible");
  const r = await claudeCheck(key, cfg, o);
  api.phoneUsage(r.model, r.usage);
  return r.verdict;
}

/** Check a typed answer: the PC when it's there, else Claude directly. Throws when neither works (then he marks it
 *  himself against the model answer). */
export async function checkAnswer(o: CheckInput): Promise<Verdict> {
  if (await reachable()) {
    try {
      return await api.check(o.prompt, o.answer, o.given, o.scope);
    } catch (e) {
      if (e instanceof PcError) throw e; // the PC answered but couldn't check (budget, Claude down): same for us
      setPcDown(true);
    }
  }
  return checkDirect(o);
}

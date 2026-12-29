// The tutor chat (his pick on the canvas, "A, revised", 27 Dec): a lesson is one continuous conversation, like the
// laptop sessions. Opened from Start:
//   1. The tutor says hello and shows today's plan (the warm-up from his reviews, then the next book steps, with
//      minutes). The header shows the lesson, the section, the book page ("Buch S. 80" opens it) and the plan as
//      segments.
//   2. The tutor drops one exercise at a time into the chat: several short items together (one send), or one
//      card (a rule, a listening, a reading, a writing task).
//   3. ONE button, next to the box at the bottom (his feedback, 27 Dec: two buttons got mixed up, and "Weiter" floated
//      on its own). While an exercise is open, ➜ sends his answers together with what's in the box (a note); with
//      fields still empty it goes to the next empty one first. With text in the box it sends a question. Otherwise it
//      is the way on: "Weiter", "Los geht's", the next step. Other choices (Mehr üben, Anders) are chips above.
//      The warm-up is skipped when one was done in the last WARMUP_GAP hours (his feedback: a review every time he
//      starts again, even straight after one, was too much), unless the day's mix is behind on reviews. Before every
//      new step the PC's mix is checked again (new ≈ 35 % of the day's cards): if it says "review", a short review round
//      goes in first, so long sessions of new steps don't leave reviews piling up (his request, 27 Dec). When the keyboard opens, the chat scrolls so the field he's typing
//      in sits just above the box.
//   4. Feedback: "3 von 5 richtig", each wrong line crossed out and fixed with the changes in bold, then the tutor
//      answers his note. Chips: Weiter · Mehr üben · Anders erklären.
//   5. Writing tasks: missing words in <English> → "Deine Wörter" (they go into his reviews) → rewrite with them.
// Everything he and the tutor say goes into ONE thread on the PC (api.main / api.frag main), shown above today's
// session. Progress is saved after every exercise (offline.ts), so × or a power cut costs nothing; with the PC off,
// rounds come from the offline bundle (questions to the tutor need the PC).
// Redesign (29 Dec, design review → tutor/app/design-plan.md): the box moves with the keyboard (keyboard-controller,
// no more hand-measured padding); the button says what it does ("Prüfen 3/5", "Senden", "Weiter"); a wrong answer gets
// a nudge and one more try before the correction; the exercise turns into its result in place and older ones fold
// away; status changes are thin dividers, not messages; a review shows as its own mode in the header; the end of a
// session is an instant summary card; new messages only pull the chat down when he's already at the bottom ("↓ Neu"
// otherwise); a question that couldn't be sent stays with "Tippen zum Wiederholen"; pull down for the book page.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Keyboard, RefreshControl, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardStickyView, type KeyboardAwareScrollViewRef } from "react-native-keyboard-controller";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Tap } from "../components/Tap";
import { T } from "../components/T";
import { CardView } from "../learn/cards";
import { SceneHeader } from "../learn/SceneHeader";
import { api, clientId } from "../lib/api";
import { checkAnswer, homeData, markDone, offlineRound, syncBundle } from "../lib/bundle";
import { pcDown, reachable } from "../lib/net";
import { clearRound, flush, saveRound, savedRound } from "../lib/offline";
import { en, getPref, setPref } from "../lib/prefs";
import { buzz } from "../lib/haptics";
import { sfx } from "../lib/sfx";
import { stop } from "../lib/sound";
import { cardLines, isGraded, type Card, type Mode, type Msg, type Round, type Served, type StepInfo, type Verdict } from "../lib/types";
import { A, C, F, R, S } from "../theme";
import { Appear, Label, MeBubble, Rich, TutorBubble, Typing } from "./Bubbles";
import { BookPages } from "./BookPages";
import { EndCard, type Summary } from "./EndCard";
import { FixedCard, GroupCard, Mark, WordsCard, WritingCard, wrongWords, type Retry, type Row } from "./Exercise";
import { nearlyRight } from "../lib/diff";
import { exercises, fillGap, gapRight, groupLabel, isWriting, notesMessage, placeholders, splitNotes } from "./flow";

type PlanItem = { mode: Mode | "resume"; label: string; title: string; minutes: number; tag: "Wiederholung" | "Neu" | "Weiter" };
type Chip = { label: string; en?: string; primary?: boolean; run: () => void };
type Item =
  | { k: "old"; id: string; m: Msg }
  | { k: "divider"; id: string; text: string }
  | { k: "tutor"; id: string; text: string }
  | { k: "me"; id: string; text: string; note?: boolean }
  | { k: "plan"; id: string; plan: PlanItem[] }
  | { k: "scene"; id: string; round: Round }
  | { k: "group"; id: string; cards: Served[]; label: string; done: boolean; rows?: Row[]; title?: string; retry?: Record<number, Retry> }
  | { k: "single"; id: string; card: Served; done: boolean }
  | { k: "writing"; id: string; card: Extract<Served, { type: "type" }>; label: string; start?: string; done: boolean }
  | { k: "single-fb"; id: string; correct: boolean; head: string; note?: string; explain?: string }
  | { k: "fixed"; id: string; mine: string; right: string; feedback?: string; correct: boolean }
  | { k: "words"; id: string; words: { en: string; de: string; note?: string }[] }
  | { k: "failed"; id: string; text: string }
  | { k: "end"; id: string; sum: Summary };

const RIGHT = ["Richtig!", "Genau!", "Super!", "Stark!", "Perfekt!", "Klasse!"];
const WRONG = ["Nicht ganz", "Fast", "Knapp daneben"];
const pick = (xs: string[]) => xs[Math.floor(Math.random() * xs.length)];
const greeting = () => {
  const h = new Date().getHours();
  return h < 11 ? "Guten Morgen" : h < 17 ? "Hallo" : h < 22 ? "Guten Abend" : "Noch wach";
};
const WARMUP_GAP = 3; // hours
const CARDS: Item["k"][] = ["group", "single", "writing", "scene", "end"];
/** Shown from its top when it arrives (a new card, or a long reply), instead of scrolling past it. */
const pinnable = (x: Item) => CARDS.includes(x.k) || (x.k === "tutor" && x.text.length > 320);
let seq = 0;
const nid = () => `i${++seq}`;

export function TutorScreen({ active, start, onExit }: { active: boolean; start: Mode | "resume"; onExit: () => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [chips, setChips] = useState<Chip[]>([]);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [plan, setPlan] = useState<PlanItem[]>([]);
  const [cur, setCur] = useState(-1);
  const [step, setStep] = useState<StepInfo | null>(null);
  const [book, setBook] = useState(false);
  const [filled, setFilled] = useState(false); // the open exercise has an answer (the button can send it)
  const [filledN, setFilledN] = useState(0); // how many of its fields are filled ("Prüfen 3/5")
  const [fresh, setFresh] = useState(false); // new messages below while he's reading further up ("↓ Neu")
  const [opened, setOpened] = useState<Record<string, boolean>>({}); // finished exercises he unfolded again
  const [blockH, setBlockH] = useState(110); // the chips + box at the bottom (the focused field stays above them)
  const insets = useSafeAreaInsets();
  const [jump, setJump] = useState(0); // ➜ with fields still empty: the open group moves to the next one
  const scroll = useRef<KeyboardAwareScrollViewRef>(null);

  // the flow's state lives in a ref: chips and cards keep callbacks from earlier renders, and those must see the
  // current state (the functions below are plain functions over it; the setters are stable)
  const f = useRef({
    plan: [] as PlanItem[], cur: -1, round: null as Round | null, exs: [] as Served[][], ex: 0,
    score: { right: 0, graded: 0 },
    open: null as null | string, // the exercise waiting for answers
    context: "", // what the tutor is told about the last exercise
    text: "", // the box at the bottom (a note sent with answers)
    fb: {} as Record<string, { rows: Row[]; cards: Served[] }>,
    pinWait: 0, // a new card was added: show it from its top (on its first layout) instead of jumping to the end
    pinned: 0, // when that happened
    draft: {} as Record<string, string[] | string>, // what's typed in the open exercise (sent with ➜)
    prevOpen: null as string | null, // the exercise that was open when the tutor dropped practice cards into the chat
    sent: Promise.resolve() as Promise<unknown>, // the last round-done post (the due count is read after it)
    reviewRounds: 0, // review rounds this session (a review session counts them: "Review round 2")
    practised: false, // the review session has moved on to practice (nothing due)
    lastGraded: -1, // answers graded in the round just finished (0 = nothing to answer: don't serve it again)
    sinceAsk: 0, // answers since the review session last asked "another round or stop?" (it asks every ~12)
    told: false, // the how-to ("fill in, then ➜") was said this session: once is enough
    woven: false, // the review round running now was put in between steps (not the warm-up)
    atEnd: true, // he's at the bottom of the chat (new messages may scroll it)
    forceEnd: false, // he just sent something: go to the end even if he was further up
    retry: {} as Record<string, Record<number, Retry>>, // exercises waiting for a second try
    first: {} as Record<string, Row[]>, // their first-try results
    totals: { answered: 0, right: 0, second: 0 }, // this session, for the end card
    steps: [] as StepInfo[], // book steps finished this session
    noWeave: false, // he said "Später" to a review before a new step: don't ask again this session
  }).current;
  f.text = text;

  const add = (...xs: Item[]) => {
    if (xs.some((x) => x.k === "me")) f.forceEnd = true;
    if (xs.some((x) => pinnable(x))) f.pinWait = Date.now();
    setItems((old) => [...old, ...xs]);
  };
  const patch = (id: string, p: Partial<Item>) => setItems((old) => old.map((x) => (x.id === id ? ({ ...x, ...p } as Item) : x)));
  const say = (t: string) => add({ k: "tutor", id: nid(), text: t });

  useEffect(() => { if (!active) stop(); }, [active]);
  // new messages: follow them only when he's at the bottom (or just sent something); otherwise a "↓ Neu" pill
  // (design review: don't yank the chat while he reads further up)
  useEffect(() => {
    if (Date.now() - Math.max(f.pinWait, f.pinned) < 800) return; // a new card: shown from its top instead
    if (!f.atEnd && !f.forceEnd) { if (items.length) setFresh(true); return; }
    f.forceEnd = false;
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 90);
    return () => clearTimeout(t);
  }, [items, typing, chips, f]);
  const onItemLayout = (x: Item, y: number) => {
    if (Date.now() - f.pinWait > 1500 || !pinnable(x) || !items.slice(-2).some((i) => i.id === x.id)) return;
    f.pinWait = 0;
    f.pinned = Date.now();
    // a new card or a long reply is shown from its top (not scrolled past it)
    setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, y - 8), animated: true }), 60);
  };
  const toEnd = () => { setFresh(false); f.atEnd = true; scroll.current?.scrollToEnd({ animated: true }); };
  // the keyboard-aware list keeps the focused field above the box by itself
  const onFocusInput = () => {};

  // ---------- talking to the tutor ----------
  const currentCard = (): Served | undefined => f.exs[f.ex]?.[0];

  const ask = async (o: { body?: string; chip?: "anders" | "mehr" }): Promise<Card[]> => {
    setTyping(true);
    const body = { main: true, cardId: currentCard()?.id, body: o.body, chip: o.chip, clientId: clientId(), context: f.context || undefined, cards: !o.chip };
    try {
      const r = await api.frag(body);
      say(r.reply);
      if (!o.chip && r.cards.length) dropChatCards(r.cards); // practice the tutor wrote: real answer cards, not a list
      return o.chip ? r.cards : [];
    } catch {
      // not queued in the outbox: a tutor error there (503) would hold up the answers queued behind it.
      // A question he typed stays, with "Tippen zum Wiederholen" (design review: never lose what he wrote)
      if (o.body && !o.chip) add({ k: "failed", id: nid(), text: o.body });
      else say("I can't reach the PC right now, so I can't answer that yet.");
      return [];
    } finally {
      setTyping(false);
    }
  };

  // ---------- the plan ----------
  const save = () => {
    if (!f.round) return;
    const cards = f.exs.flat();
    const idx = f.exs.slice(0, f.ex).reduce((n, g) => n + g.length, 0);
    if (idx < cards.length) saveRound({ round: { ...f.round, cards }, idx, right: f.score.right, graded: f.score.graded });
  };

  const isWarmup = () => f.round?.kind === "review" && f.plan[f.cur]?.tag === "Wiederholung" && !f.woven && start !== "review";

  const dropExercise = () => {
    const g = f.exs[f.ex];
    if (!g) return;
    save();
    const id = nid();
    f.open = null;
    setFilled(false);
    setJump(0);
    if (g.length > 1 || g[0].type === "gap" || (g[0].type === "type" && !isWriting(g[0]))) {
      f.open = id;
      add({ k: "group", id, cards: g, label: groupLabel(g, isWarmup()), done: false });
      setChips([]);
    } else if (isWriting(g[0])) {
      f.open = id;
      add({ k: "writing", id, card: g[0] as Extract<Served, { type: "type" }>, label: `Schreiben${en(" · writing") ?? ""}`, done: false });
      setChips([]);
    } else {
      if (isGraded(g[0])) f.open = id;
      add({ k: "single", id, card: g[0], done: false });
      setChips(isGraded(g[0]) ? [] : [{ label: "Weiter", en: "next", primary: true, run: next }]);
    }
  };

  /** Practice items from a tutor reply, as an exercise in the chat (checked like the lesson's, not part of its score).
   *  An exercise still open goes back to being the open one after these are answered. */
  const dropChatCards = (cards: Card[]) => {
    const served = cards.map((c) => ({ ...c, meta: { kind: "practice", chat: true } }) as Served);
    if (f.open) f.prevOpen = f.open;
    const id = nid();
    f.open = id;
    setFilled(false);
    setJump(0);
    add({ k: "group", id, cards: served, label: `Übung · ${served.length} ${served.length === 1 ? "Satz" : "Sätze"}`, done: false });
  };
  const isChat = (cards: Served[]) => !!cards[0]?.meta.chat;
  /** After feedback: chat practice goes back to what was open; anything else goes on as usual. */
  const doneFeedback = (cards: Served[]) => {
    if (isChat(cards) && f.prevOpen) {
      f.open = f.prevOpen;
      f.prevOpen = null;
      setFilled(hasAnswers(f.open));
      return;
    }
    afterFeedback();
  };

  const startRound = (r: Round) => {
    f.round = r;
    f.exs = exercises(r.cards);
    f.ex = 0;
    f.score = { right: 0, graded: 0 };
    if (r.step) setStep(r.step);
    // one short line, the how-to only the first time in a session (his wish, 28 Dec: no repeated warm-up talk mid-lesson)
    // a review is a divider, not a message (design review: status changes don't need the tutor to talk)
    if (r.kind === "review" || r.kind === "practice") {
      f.reviewRounds += 1;
      const n = r.cards.length;
      const due = r.status?.due ? ` · ${r.status.due} fällig` : "";
      const what = r.kind === "practice" ? "Üben · deine schwächsten Punkte" : start === "review" ? `Wiederholung · Runde ${f.reviewRounds}`
        : f.woven ? "Kurze Wiederholung" : "Warm-up";
      add({ k: "divider", id: nid(), text: `${what} · ${n} Karten${due}` });
      if (!f.told) say("Fill in the answers, then press **Prüfen** at the bottom. Ask me anything in between.");
      f.told = true;
    } else if (r.step) {
      const s = r.step;
      const pages = s.pages?.length ? ` · book p. ${s.pages.join("–")}` : "";
      say(`**Part ${s.section} · ${s.label}: ${s.title}**\nStep ${s.no} of ${s.of}${pages} · about ${r.minutes ?? s.minutes} min.` +
        (s.goals.length ? `\n\nIn part ${s.section} you'll learn to:\n${s.goals.map((g) => `• ${g}`).join("\n")}` : ""));
    }
    if (r.scene) add({ k: "scene", id: nid(), round: r });
    saveRound({ round: r, idx: 0, right: 0, graded: 0 });
    dropExercise();
  };

  /** A round saved mid-way (× or a power cut): the cards done stay in the saved round, so the saved index stays right. */
  const resumeRound = () => {
    const s = savedRound();
    if (!s) return false;
    f.round = s.round;
    f.exs = [s.round.cards.slice(0, s.idx), ...exercises(s.round.cards.slice(s.idx))].filter((g) => g.length);
    f.ex = s.idx ? 1 : 0;
    f.score = { right: s.right, graded: s.graded };
    if (s.round.step) setStep(s.round.step);
    say(`Let's carry on where we stopped: **${s.round.title}**.`);
    if (s.round.scene) add({ k: "scene", id: nid(), round: s.round });
    dropExercise();
    return true;
  };

  const loadRound = async (mode: Mode): Promise<Round | null> => {
    let r: Round | null = null;
    if (await reachable()) {
      await flush(); // the PC's mix should know about answers made offline
      r = await api.next(mode, start === "review" ? 10 : undefined).catch(() => null); // the review session: longer rounds
    }
    return r ?? offlineRound(mode);
  };

  const runPlan = async (i: number): Promise<void> => {
    const p = f.plan[i];
    f.cur = i;
    setCur(i);
    setChips([]);
    if (!p) return;
    if (p.mode === "resume") { if (resumeRound()) return; return nextPlan(); }
    setTyping(true);
    // the day's mix (the PC's quota: new material ≈ 35 % of the cards, an accuracy brake, reviews first when many are
    // due): when it says "review" before a new step, a short review round goes in first, so reviews never pile up
    // (since 29 Dec it's offered, with "Später", instead of slipped in: a divider and two chips)
    if (p.mode === "new" && f.plan[i - 1]?.mode !== "review" && !f.noWeave) {
      const h = (await homeData()).home;
      if (h && h.recommend === "review" && h.reviews.due > 0) {
        setTyping(false);
        add({ k: "divider", id: nid(), text: `Erst kurz wiederholen? · ${h.reviews.due} fällig` });
        setChips([
          { label: "Wiederholen", en: "~5 cards first", primary: true, run: () => {
            f.plan.splice(i, 0, { mode: "review", label: "Wiederholen", title: `~5 cards · ${h.reviews.due} due`, minutes: h.reviews.minutes, tag: "Wiederholung" });
            setPlan([...f.plan]);
            f.woven = true;
            runPlan(i);
          } },
          { label: "Später", en: "straight on", run: () => { f.noWeave = true; runPlan(i); } },
        ]);
        return;
      }
    }
    const r = await loadRound(p.mode);
    setTyping(false);
    if (!r) {
      say("I can't reach the PC, and the offline pack has nothing left for this. Is Tailscale on?");
      setChips([{ label: "Nochmal", en: "try again", primary: true, run: () => runPlan(i) }, { label: "Startseite", en: "home", run: close }]);
      return;
    }
    if ((r.kind === "done" || !r.cards.length) && start === "review" && f.practised) {
      say("That's everything I can practise right now. Super gemacht! 💪");
      return endSession();
    }
    if (r.kind === "done" || !r.cards.length) {
      f.woven = false;
      say(p.mode === "review" ? "Nothing due for review, so straight on to the new part!" : "Nothing more for today: new steps are on their way.");
      return nextPlan();
    }
    startRound(r);
  };

  /** One more review round, added to the plan. */
  const reviewRound = (due: number, minutes: number) => {
    f.plan = [...f.plan, due > 0 ? { mode: "review", label: "Wiederholen", title: `~5 cards · ${due} due`, minutes, tag: "Wiederholung" }
      : { mode: "review", label: "Üben", title: "practice · your weakest points", minutes, tag: "Wiederholung" }];
    setPlan(f.plan);
    f.woven = true; // "Quick review …", not another warm-up
    runPlan(f.plan.length - 1);
  };

  const nextPlan = async (): Promise<void> => {
    if (f.cur + 1 < f.plan.length) return runPlan(f.cur + 1);
    // the plan is done. A review session (the home screen's "Wiederholen") goes on round by round until nothing is due
    // or he stops (it used to stop after one round of 18 due: his report, 28 Dec)
    if (!pcDown()) await Promise.race([f.sent, new Promise((ok) => setTimeout(ok, 3000))]);
    const h = (await homeData()).home;
    const due = h?.reviews.due ?? 0;
    if (start === "review") {
      // a round with nothing to answer changes nothing on the PC: offering it again would loop (29 Dec)
      // rounds chain on their own; "another round or stop?" only every ~12 answers (his wish, 29 Dec: longer sessions)
      f.sinceAsk += Math.max(0, f.lastGraded);
      const askNow = f.sinceAsk >= 12 || f.lastGraded === 0;
      if (!askNow && (due > 0 || f.practised)) return reviewRound(due, h?.reviews.minutes ?? 3);
      f.sinceAsk = 0;
      if (due > 0 && f.lastGraded !== 0) {
        say(`**${due} still due.** Another round (about ${h!.reviews.minutes} min), or stop here?`);
        setChips([{ label: "Noch eine Runde", en: `${due} due`, primary: true, run: () => reviewRound(due, h!.reviews.minutes) },
          { label: "Fertig für heute", en: "done for today", run: () => endSession(h?.next?.title) }]);
        return;
      }
      // nothing due: practice on his weakest points, round after round, until he stops
      say(f.practised ? "Another practice round, or stop here?" : "**Nothing due anymore.** 🎉 Want to keep going? I'll pick your weakest points.");
      f.practised = true;
      setChips([{ label: "Weiter üben", en: "keep practising", primary: true, run: () => reviewRound(0, h?.reviews.minutes ?? 3) },
        { label: "Fertig für heute", en: "done for today", run: () => endSession(h?.next?.title) }]);
      return;
    }
    // one more step if there is one (and a review round if some are due)
    const more: Chip[] = [];
    if (h?.next) more.push({ label: `Noch ein Schritt: ${h.next.title}`, en: `about ${h.next.minutes} min`, primary: true, run: () => addStep(h.next!) });
    if (due > 0) more.push({ label: "Noch eine Review-Runde", en: `${due} due`, run: () => reviewRound(due, h!.reviews.minutes) });
    more.push({ label: "Fertig für heute", en: "done for today", primary: !h?.next, run: close });
    add({ k: "end", id: nid(), sum: summary(h?.next?.title) });
    say(h?.next ? "That was today's plan. One more step, or stop here for today?" : "That's everything for today. Super gemacht!");
    setChips(more);
  };

  const summary = (next?: string): Summary => ({ ...f.totals, steps: [...f.steps], next });
  /** The end card, at once (the saves run behind it), then the way home. */
  const endSession = (next?: string) => {
    add({ k: "end", id: nid(), sum: summary(next) });
    setChips([{ label: "Zur Startseite", en: "home", primary: true, run: close }]);
  };

  const addStep = (s: StepInfo) => {
    f.plan = [...f.plan, { mode: "new", label: `${s.section} ${s.label}`, title: s.title, minutes: s.minutes, tag: "Neu" }];
    setPlan(f.plan);
    runPlan(f.plan.length - 1);
  };

  const finishRound = () => {
    const r = f.round;
    if (!r) return;
    sfx("done");
    clearRound();
    if (r.kind === "review") setPref("lastWarmup", Date.now());
    markDone(r); // the offline bundle won't serve it again
    const sent = api.roundDone(r.id, r.kind);
    f.sent = sent.catch(() => {});
    (pcDown() ? Promise.resolve() : sent).finally(() => { syncBundle(); });
    const { right, graded } = f.score;
    f.lastGraded = graded;
    const isStep = r.kind !== "review" && r.kind !== "practice" && !!r.step;
    if (isStep) f.steps.push(r.step!);
    const last = isStep && r.step!.no === r.step!.of;
    // a divider, not a message (the score is already on the cards); a whole part done gets the end card
    const what = r.kind === "practice" || r.kind === "review" ? (start === "review" || r.kind === "practice" ? "Runde" : f.woven ? "Wiederholung" : "Warm-up") : "Schritt";
    add({ k: "divider", id: nid(), text: `✓ ${what} fertig${graded ? ` · ${right} von ${graded} richtig` : ""}` });
    if (last && f.plan[f.cur + 1]) add({ k: "end", id: nid(), sum: summary() }); // at the plan's end, nextPlan shows it
    f.round = null;
    f.woven = false;
    f.context = "";
    const nxt = f.plan[f.cur + 1];
    if (nxt) setChips([{ label: `Weiter: ${nxt.label}`, en: nxt.title, primary: true, run: nextPlan }, { label: "Pause", en: "back home", run: close }]);
    else nextPlan();
  };

  function next() {
    stop();
    f.ex += 1;
    if (f.ex < f.exs.length) dropExercise();
    else finishRound();
  }

  const afterFeedback = () => {
    const card = currentCard();
    const c: Chip[] = [{ label: "Weiter", en: "next", primary: true, run: next }];
    if (card?.concept && !pcDown()) {
      c.push({ label: "Mehr üben", en: "more practice", run: async () => {
        add({ k: "me", id: nid(), text: "More practice, please." });
        const cards = await ask({ chip: "mehr" });
        // practice cards from the tutor come right after this exercise (and go into the review pool on the PC)
        if (cards.length) f.exs.splice(f.ex + 1, 0, ...exercises(cards.map((x) => ({ ...x, meta: { kind: "practice", pool: true } }) as Served)));
        afterFeedback();
      } });
      c.push({ label: "Anders erklären", en: "explain differently", run: async () => {
        add({ k: "me", id: nid(), text: "Can you explain that another way?" });
        await ask({ chip: "anders" });
        afterFeedback();
      } });
    }
    setChips(c);
  };

  // ---------- answers ----------
  const post = (card: Served, correct: boolean, given?: string) => {
    if (!f.round) return;
    const { prompt, correct: correctAnswer } = cardLines(card);
    api.answer({ cardId: card.id, roundId: f.round.id, kind: card.meta.kind, concept: card.concept, correct, given, prompt,
      correctAnswer, mistakeId: card.meta.mistakeId, pool: card.meta.pool });
    f.score = { right: f.score.right + (correct ? 1 : 0), graded: f.score.graded + 1 };
    f.totals.answered += 1;
    if (correct) f.totals.right += 1;
  };

  /** What's in the box goes with the answers, as a note (and the box is cleared). */
  const takeNote = () => {
    const n = f.text.trim();
    if (n) { setText(""); add({ k: "me", id: nid(), text: n, note: true }); }
    return n;
  };

  const submitGroup = async (id: string, cards: Served[], given: string[]) => {
    if (f.open !== id) return;
    const retrying = f.retry[id]; // the second try
    patch(id, { done: true });
    Keyboard.dismiss();
    const split = given.map((g, i) => splitNotes(g, cards[i].type === "gap"));
    given = split.map((x) => x.answer);
    const asked = notesMessage(split.map((x, i) => ({ n: i + 1, notes: x.notes })));
    const typed = takeNote();
    const note = [typed, asked].filter(Boolean).join("\n\n");
    if (asked) add({ k: "me", id: nid(), text: asked, note: true });
    setTyping(true);
    const hints: string[] = [];
    const rows: Row[] = await Promise.all(cards.map(async (c, i): Promise<Row> => {
      if (retrying && !(i in retrying)) return f.first[id][i]; // right the first time: locked
      const g = given[i] ?? "";
      if (c.type === "gap") {
        const ok = !!g && gapRight(c, g);
        return { n: i + 1, ok, mine: g ? fillGap(c.text, g) : "", right: fillGap(c.text, c.answer[0]), why: ok ? undefined : c.explain };
      }
      if (c.type !== "type") return { n: i + 1, ok: false, mine: g, right: cardLines(c).correct };
      if (!g) return { n: i + 1, ok: false, mine: "", right: c.answer[0], why: c.explain };
      try {
        const v = await checkAnswer({ prompt: c.prompt, answer: c.answer, given: g, scope: c.scope }); // exact matches cost nothing on the PC
        if (v.hint) hints[i] = v.hint;
        return { n: i + 1, ok: v.correct, mine: g, right: v.correct ? g : v.corrected || c.answer[0], why: v.correct ? undefined : v.feedback || c.explain };
      } catch {
        return { n: i + 1, ok: null, mine: g, right: c.answer[0] }; // neither the PC nor Claude: he marks it himself
      }
    }));
    setTyping(false);
    // first try with mistakes he can fix: a nudge (his wrong words underlined, a hint without the answer) and one more
    // try, before the correction (design review: Lyster & Ranta). Empty fields and unchecked ones don't get one.
    const fixable = retrying ? [] : rows.map((r, i) => (r.ok === false && r.mine ? i : -1)).filter((i) => i >= 0);
    if (fixable.length) {
      f.first[id] = rows;
      const retry: Record<number, Retry> = {};
      for (const i of fixable) {
        const gap = cards[i].type === "gap";
        retry[i] = { wrong: gap ? [given[i]] : wrongWords(rows[i].mine, rows[i].right), hint: hints[i] };
      }
      f.retry[id] = retry;
      patch(id, { done: false, retry });
      setFilled(true);
      sfx("wrong");
      if (note) ask({ body: note }); // his questions get their answer now
      return; // the exercise stays open: "Nochmal prüfen"
    }
    f.open = null;
    const first = f.first[id];
    const final = rows.map((r, i) => (first?.[i]?.ok === false && r.ok ? { ...r, second: true } : r));
    delete f.retry[id];
    // the review schedule hears the first try: right on the second try still counts as a slip
    if (!isChat(cards)) final.forEach((r, i) => { if (r.ok !== null) post(cards[i], !!r.ok && !r.second, given[i]); });
    const second = final.filter((r) => r.second).length;
    f.totals.second += second;
    const right = final.filter((r) => r.ok).length;
    sfx(right === final.length ? "right" : "wrong");
    f.fb[id] = { rows: final, cards };
    patch(id, { done: true, rows: final, retry: undefined, title: `${right} von ${final.length} richtig${second ? ` · ${second} im 2. Versuch` : ""}` });
    f.context = exerciseContext(cards, final);
    if (note) await ask({ body: note });
    if (!final.some((r) => r.ok === null)) doneFeedback(cards);
  };

  const markRow = (fid: string, n: number, ok: boolean) => {
    const fb = f.fb[fid];
    if (!fb || fb.rows[n - 1]?.ok !== null) return;
    fb.rows = fb.rows.map((r) => (r.n === n ? { ...r, ok } : r));
    if (!isChat(fb.cards)) post(fb.cards[n - 1], ok, fb.rows[n - 1].mine);
    patch(fid, { rows: fb.rows });
    if (!fb.rows.some((r) => r.ok === null)) doneFeedback(fb.cards);
  };

  const answerSingle = (id: string, card: Served, correct: boolean, given?: string, note?: string) => {
    if (f.open !== id) return;
    f.open = null;
    patch(id, { done: true });
    post(card, correct, given);
    sfx(correct ? "right" : "wrong");
    const n = takeNote();
    add({ k: "single-fb", id: nid(), correct, head: pick(correct ? RIGHT : WRONG), note, explain: correct ? undefined : card.explain }); // picked once (picked in render, it changed with every key he typed)
    const l = cardLines(card);
    f.context = `Card (${card.type}): ${l.prompt}\nRight answer: ${l.correct}\nHe answered: ${given ?? "(a choice)"} → ${correct ? "right" : "wrong"}`;
    if (n) ask({ body: n }).then(afterFeedback);
    else afterFeedback();
  };

  /** A writing task. First time: check it, then his words and a rewrite if he used <placeholders>. */
  const submitWriting = async (id: string, card: Extract<Served, { type: "type" }>, given: string, rewrite: boolean) => {
    if (f.open !== id) return;
    f.open = null;
    patch(id, { done: true });
    setChips([]);
    Keyboard.dismiss();
    const note = takeNote();
    setTyping(true);
    const prompt = card.questions?.length ? `${card.prompt}\n${card.questions.map((q, i) => `${i + 1}. ${q}`).join("\n")}` : card.prompt;
    let v: Verdict | null = null;
    try { v = await checkAnswer({ prompt, answer: card.answer, given, scope: card.scope }); } catch {}
    setTyping(false);
    if (!v) {
      say(`I can't check this right now (no connection). Here's a model answer to compare with:\n*${card.answer[0]}*`);
      if (!rewrite) post(card, true, given); // writing isn't marked down when it can't be checked
      return afterFeedback();
    }
    const ok = v.correct || nearlyRight(given, v.corrected || given); // a long text with 1–2 slips is "fast richtig"
    if (!rewrite) post(card, ok, given);
    sfx(ok ? "right" : "wrong");
    add({ k: "fixed", id: nid(), mine: given, right: v.corrected || given, feedback: v.feedback, correct: ok });
    f.context = `Writing task: ${prompt}\nHe wrote: ${given}\nCorrected: ${v.corrected}\nFeedback: ${v.feedback}`;
    const words = (v.words ?? []).filter((w) => w.de);
    if (words.length) {
      add({ k: "words", id: nid(), words });
      for (const w of words) api.lookup(w.de, v.corrected || given); // looked-up words become review cards on the PC
    }
    if (note) await ask({ body: note });
    if (!rewrite && placeholders(given).length) {
      say("Now write it again with the German words (change what you like, add a sentence if you want).");
      const rid = nid();
      f.open = rid;
      f.draft[rid] = given;
      setFilled(true);
      add({ k: "writing", id: rid, card, label: `Jetzt nochmal${en(" · rewrite it") ?? ""}`, start: given, done: false });
      setChips([{ label: "Überspringen", en: "skip", run: () => { f.open = null; setFilled(false); patch(rid, { done: true }); afterFeedback(); } }]);
      return;
    }
    afterFeedback();
  };

  // ---------- the box at the bottom: a question or comment, any time ----------
  const openItem = () => (f.open ? items.find((x) => x.id === f.open) : undefined);
  const hasAnswers = (id: string) => {
    const d = f.draft[id];
    return Array.isArray(d) ? d.some((x) => x.trim()) : !!d?.trim();
  };
  const sendAnswers = () => {
    const o = openItem();
    if (!o || (o.k !== "group" && o.k !== "writing") || !hasAnswers(o.id)) return;
    buzz("tap");
    const d = f.draft[o.id];
    setFilled(false);
    if (o.k === "group") submitGroup(o.id, o.cards, (d as string[]).map((x) => x.trim()));
    else submitWriting(o.id, o.card, (d as string).trim(), o.start !== undefined);
  };
  const send = () => {
    const o = openItem();
    if (o && (o.k === "group" || o.k === "writing") && hasAnswers(o.id)) {
      const d = f.draft[o.id];
      // fields still empty: the group goes to the next one (and calls sendAnswers when there's none left to visit)
      if (o.k === "group" && !o.retry && (d as string[]).some((x) => !x.trim())) { setJump((j) => j + 1); return; }
      return sendAnswers();
    }
    const b = text.trim();
    if (!b) {
      const p = chips.find((c) => c.primary);
      if (p) { setChips([]); p.run(); }
      return;
    }
    setText("");
    add({ k: "me", id: nid(), text: b });
    ask({ body: b });
  };

  function close() { stop(); Keyboard.dismiss(); onExit(); }

  // ---------- start: the thread so far, hello, today's plan ----------
  useEffect(() => {
    let gone = false;
    (async () => {
      setTyping(true);
      const [old, h] = await Promise.all([api.main().catch(() => null), homeData()]);
      if (gone) return;
      setTyping(false);
      const hist: Item[] = (old?.messages ?? []).slice(-12).map((m) => ({ k: "old", id: `m${m.id}`, m }));
      if (hist.length) hist.push({ k: "divider", id: nid(), text: "Heute" });
      const saved = start === "resume" ? savedRound() : null;
      const home = h.home;
      const p: PlanItem[] = [];
      if (saved) p.push({ mode: "resume", label: saved.round.step ? `${saved.round.step.section} ${saved.round.step.label}` : "Weiter", title: saved.round.title,
        minutes: Math.max(2, Math.round(((saved.round.cards.length - saved.idx) / Math.max(1, saved.round.cards.length)) * (saved.round.minutes ?? 8))), tag: "Weiter" });
      const warmedUp = Date.now() - getPref("lastWarmup") < WARMUP_GAP * 3600_000;
      if (start !== "resume" && home && home.reviews.due > 0 && (start === "review" || !warmedUp || home.recommend === "review"))
        p.push(start === "review"
          ? { mode: "review", label: "Wiederholen", title: `${home.reviews.due} due · rounds of ~5 cards`, minutes: home.reviews.minutes, tag: "Wiederholung" }
          : { mode: "review", label: "Warm-up", title: `~5 cards now · ${home.reviews.due} due`, minutes: home.reviews.minutes, tag: "Wiederholung" });
      if (start === "review" && home && home.reviews.due === 0) { // nothing due: straight to practice
        p.push({ mode: "review", label: "Üben", title: "practice · your weakest points", minutes: home.reviews.minutes || 3, tag: "Wiederholung" });
        f.practised = true;
      }
      if (start !== "review" && home?.next && saved?.round.step?.roundId !== home.next.roundId)
        p.push({ mode: "new", label: `${home.next.section} ${home.next.label}`, title: home.next.title, minutes: home.next.minutes, tag: "Neu" });
      if (start === "new" && home?.after)
        p.push({ mode: "new", label: `${home.after.section} ${home.after.label}`, title: home.after.title, minutes: home.after.minutes, tag: "Neu" });
      f.plan = p;
      setPlan(p);
      const first = saved?.round.step ?? home?.next;
      if (first) setStep(first);
      const week = home && home.week.days > 1 ? ` This week: ${home.week.days} days of practice${home.week.accuracy !== null ? `, ${home.week.accuracy} % right` : ""}.` : "";
      const off = h.offline ? "\n\n(The PC is out of reach right now, so we're using the offline pack.)" : "";
      setItems([...hist,
        { k: "tutor", id: nid(), text: `${greeting() === "Noch wach" ? "Noch wach, Martin? 🌙" : `${greeting()}, Martin!`}${week}${off}` },
        p.length ? { k: "plan", id: nid(), plan: p } : { k: "tutor", id: nid(), text: "Nothing is due and no new step is ready today. Ask me anything!" },
      ]);
      if (p.length) setChips([{ label: "Los geht's", en: "let's go", primary: true, run: () => { add({ k: "me", id: nid(), text: "Los geht's!" }); runPlan(0); } }]);
    })();
    return () => { gone = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the session opens
  }, []);

  // ---------- drawing ----------
  const head = step;
  const reviewing = f.round?.kind === "review" || f.round?.kind === "practice";
  const sectionLine = reviewing ? (f.round?.kind === "practice" ? "Üben" : start === "review" ? `Wiederholung · Runde ${f.reviewRounds}` : "Wiederholung")
    : head ? `${head.section} · ${head.sectionTitle}` : "Tutor";
  const o = openItem();
  const answering = !!o && (o.k === "group" || o.k === "writing");
  const retrying = !!o && o.k === "group" && !!o.retry;
  const noteMode = answering && !!text.trim();
  const canSend = !!text.trim() || (answering && filled);
  // nothing to send: the button is the way on ("Weiter", "Los geht's", the next step)
  const goOn = !text.trim() && !answering ? chips.find((c) => c.primary) : undefined;
  // the button always says what it does (design review: one button with four jobs and only an arrow was a mode error)
  const action = goOn ? goOn.label
    : answering ? (o.k === "group" ? (retrying ? "Nochmal prüfen" : `Prüfen ${filledN}/${o.cards.length}`) : "Prüfen")
    : "Senden";
  const lastResult = [...items].reverse().find((x) => x.k === "group" && x.rows)?.id;

  const render = (x: Item): ReactNode => {
    switch (x.k) {
      case "old":
        return x.m.author === "me" ? <MeBubble text={x.m.body} faded /> : <TutorBubble faded><Rich text={x.m.body} /></TutorBubble>;
      case "divider":
        return (
          <Animated.View entering={FadeIn.duration(250)} style={{ flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 4 }}>
            <View style={{ flex: 1, height: 1, backgroundColor: C.line }} /><T v="label" style={{ maxWidth: "75%", textAlign: "center" }}>{x.text}</T><View style={{ flex: 1, height: 1, backgroundColor: C.line }} />
          </Animated.View>
        );
      case "tutor": return <Appear><TutorBubble><Rich text={x.text} /></TutorBubble></Appear>;
      case "me": return <Appear><MeBubble text={x.text} note={x.note} /></Appear>;
      case "failed":
        return (
          <Tap onPress={() => { setItems((old) => old.filter((i) => i.id !== x.id)); ask({ body: x.text }); }} label="Nicht gesendet. Tippen zum Wiederholen"
            style={{ alignSelf: "flex-end", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36, paddingHorizontal: 6 }}>
            <Ionicons name="alert-circle-outline" size={16} color={C.bad} />
            <T v="small" color={C.text}>Nicht gesendet · <T v="small" color={C.accent} style={{ fontFamily: F.semibold }}>Tippen zum Wiederholen</T></T>
          </Tap>
        );
      case "plan": return <Appear card><TutorBubble card><PlanCard plan={x.plan} /></TutorBubble></Appear>;
      case "scene":
        return <Appear card><View style={{ marginLeft: 36, borderRadius: R.lg, overflow: "hidden", borderWidth: 1, borderColor: C.line }}><SceneHeader scene={x.round.scene!} /></View></Appear>;
      case "group": {
        const collapsed = !!x.rows && x.id !== lastResult && !opened[x.id];
        return (
          <Appear card>
            <TutorBubble card>
              <GroupCard cards={x.cards} label={x.label} done={x.done} rows={x.rows} title={x.title} retry={x.retry} onFocusInput={onFocusInput}
                collapsed={collapsed} onToggle={x.rows && x.id !== lastResult ? () => setOpened((m) => ({ ...m, [x.id]: !m[x.id] })) : undefined}
                onMark={(n, ok) => markRow(x.id, n, ok)}
                jump={x.id === f.open ? jump : 0} onReady={sendAnswers}
                onChange={(g) => { f.draft[x.id] = g; setFilled(g.some((v) => v.trim())); setFilledN(g.filter((v) => v.trim()).length); }} />
            </TutorBubble>
          </Appear>
        );
      }
      case "writing":
        return (
          <Appear card>
            <TutorBubble card>
              <WritingCard card={x.card} label={x.label} start={x.start} done={x.done}
                onFocusInput={onFocusInput} onChange={(t) => { f.draft[x.id] = t; setFilled(!!t.trim()); }} />
            </TutorBubble>
          </Appear>
        );
      case "single":
        return (
          <Appear card>
            <TutorBubble card>
              <CardView card={x.card} done={x.done} onAnswer={(ok, given, note) => answerSingle(x.id, x.card, ok, given, note)} />
            </TutorBubble>
          </Appear>
        );
      case "single-fb":
        return (
          <Appear>
            <TutorBubble>
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <Mark ok={x.correct} />
                <T v="heading">{x.head}</T>
              </View>
              {x.note ? <T>{x.note}</T> : null}
              {x.explain ? <T v="small" color={C.muted}>{x.explain}</T> : null}
            </TutorBubble>
          </Appear>
        );
      case "fixed":
        return <Appear card><TutorBubble card><FixedCard mine={x.mine} right={x.right} feedback={x.feedback} correct={x.correct} /></TutorBubble></Appear>;
      case "words":
        return <Appear card><TutorBubble card><WordsCard words={x.words} added /></TutorBubble></Appear>;
      case "end":
        return <Appear card><TutorBubble card><EndCard sum={x.sum} /></TutorBubble></Appear>;
    }
  };

  return (
    <View style={{ flex: 1 }}>
      {/* header: lesson, section, book page, today's plan as segments; a review shows as its own mode (purple) */}
      <View style={[styles.head, reviewing && { borderTopWidth: 3, borderTopColor: A.review.fg }]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Tap onPress={close} label="Zur Startseite" style={{ width: 48, height: 48, justifyContent: "center", alignItems: "center", borderRadius: 24 }}>
            <Ionicons name="close" size={26} color={C.muted} />
          </Tap>
          <View style={{ flex: 1 }}>
            <T v="meta" numberOfLines={1}>{head ? `Lektion ${head.lesson}${head.lessonTitle ? ` · ${head.lessonTitle}` : ""}${!reviewing && head.of > 1 ? ` · Schritt ${head.no} von ${head.of}` : ""}` : "Deutsch"}</T>
            <T style={{ fontFamily: F.bold, fontSize: S.body, lineHeight: 22, color: reviewing ? A.review.fg : C.text }} numberOfLines={1}>{sectionLine}</T>
          </View>
          {pcDown() ? (
            <View accessibilityLabel="Offline" style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.warn }} />
              <T v="meta">offline</T>
            </View>
          ) : null}
          {head?.pages?.length ? (
            <Tap onPress={() => setBook(true)} style={styles.book} label={`Buch Seite ${head.pages[0]}`}>
              <Ionicons name="book-outline" size={15} color={C.text} />
              <T style={{ fontFamily: F.semibold, fontSize: S.sm, lineHeight: 19 }}>S. {head.pages[0]}</T>
            </Tap>
          ) : null}
        </View>
        {plan.length ? (
          <View style={{ flexDirection: "row", gap: 6, paddingLeft: 10 }}>
            {plan.map((p, i) => (
              <View key={i} style={{ flex: 1, gap: 4 }}>
                <View style={{ height: 5, borderRadius: 3, backgroundColor: i < cur ? C.accent : i === cur ? (p.tag === "Wiederholung" ? A.review.fg : C.accent) : C.line }} />
                <T numberOfLines={1} style={{ fontSize: S.xs, lineHeight: 16, fontFamily: i === cur ? F.semibold : F.regular, color: i === cur ? C.text : C.muted }}>{p.label}</T>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      <KeyboardAwareScrollView ref={scroll} style={{ flex: 1 }} bottomOffset={blockH + 12}
        onScroll={(e) => {
          const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
          f.atEnd = contentOffset.y + layoutMeasurement.height >= contentSize.height - 120;
          if (f.atEnd && fresh) setFresh(false);
        }} scrollEventThrottle={50}
        // pull down at the top: the book page of this step slides in
        refreshControl={head?.pages?.length ? <RefreshControl refreshing={false} onRefresh={() => setBook(true)} colors={[C.accent]} progressBackgroundColor={C.surface} /> : undefined}
        contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
        {items.map((x) => <View key={x.id} onLayout={(e) => onItemLayout(x, e.nativeEvent.layout.y)}>{render(x)}</View>)}
        {typing ? <Typing /> : null}
      </KeyboardAwareScrollView>

      <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
        <View onLayout={(e) => setBlockH(e.nativeEvent.layout.height)} style={{ backgroundColor: C.ink }}>
          {fresh ? (
            <Animated.View entering={FadeIn} exiting={FadeOut} style={{ position: "absolute", top: -48, alignSelf: "center" }}>
              <Tap onPress={toEnd} label="Zu den neuen Nachrichten" style={styles.fresh}>
                <Ionicons name="arrow-down" size={15} color={C.onAccent} />
                <T style={{ fontFamily: F.semibold, fontSize: S.sm, lineHeight: 19, color: C.onAccent }}>Neu</T>
              </Tap>
            </Animated.View>
          ) : null}
          {chips.filter((c) => !c.primary).length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }}
              contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingTop: 8, alignItems: "center" }} keyboardShouldPersistTaps="handled">
              {chips.filter((c) => !c.primary).map((c, i) => (
                <Tap key={i} onPress={() => { setChips([]); c.run(); }} style={styles.chip}>
                  <T style={{ fontFamily: F.semibold, fontSize: S.sm, lineHeight: 19, color: C.text }} numberOfLines={1}>{c.label}</T>
                  {en(c.en) ? <T numberOfLines={1} v="label">{c.en}</T> : null}
                </Tap>
              ))}
            </ScrollView>
          ) : null}
          <View style={[styles.composer, { paddingBottom: 10 }]}>
            <TextInput value={text} onChangeText={setText} multiline placeholderTextColor={C.faint}
              placeholder={answering ? "Notiz oder Frage dazu …" : "Frag mich etwas …"}
              style={[styles.input, noteMode && { borderColor: A.word.fg }]} />
            <Tap onPress={send} disabled={!goOn && !canSend} label={action}
              style={[styles.go, !goOn && !canSend && { opacity: 0.4 }]}>
              <T numberOfLines={1} style={{ fontFamily: F.bold, fontSize: S.md, lineHeight: 20, color: C.onAccent, flexShrink: 1 }}>{action}{noteMode ? " + Notiz" : ""}</T>
              <Ionicons name={answering ? "checkmark" : goOn ? "arrow-forward" : "send"} size={17} color={C.onAccent} />
            </Tap>
          </View>
        </View>
      </KeyboardStickyView>
      <BookPages pages={head?.pages ?? []} open={book} onClose={() => setBook(false)} />
    </View>
  );
}

/** "Heute · ca. 25 Min.": the plan, one row per part. */
function PlanCard({ plan }: { plan: PlanItem[] }) {
  const total = plan.reduce((m, p) => m + (p.minutes || 0), 0);
  return (
    <>
      <Label>Heute{total ? ` · ca. ${total} Min.` : ""}</Label>
      {plan.map((p, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
          <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: C.raised, alignItems: "center", justifyContent: "center" }}>
            <T style={{ fontSize: S.xs, lineHeight: 16, fontFamily: F.semibold, color: C.muted }}>{i + 1}</T>
          </View>
          <View style={{ flex: 1 }}>
            <T style={{ fontFamily: F.semibold, fontSize: S.sm, lineHeight: 19 }}>{p.label}</T>
            <T v="small" color={C.muted}>{p.title}{p.minutes ? ` · ${p.minutes} Min.` : ""}</T>
          </View>
          <T style={{ fontSize: S.xs, lineHeight: 16, fontFamily: F.semibold, color: p.tag === "Wiederholung" ? A.review.fg : C.accent }}>{p.tag}</T>
        </View>
      ))}
      <T v="small" color={C.muted}>You can ask me anything at any point: just type below.</T>
    </>
  );
}

/** What the tutor is told about the exercise just answered (so it can answer his note or question about it). */
function exerciseContext(cards: Served[], rows: Row[]) {
  return cards.map((c, i) => {
    const r = rows[i];
    const q = c.type === "gap" ? c.text : c.type === "type" ? c.prompt : cardLines(c).prompt;
    return `${i + 1}. ${q}\n   he wrote: ${r?.mine || "(nothing)"} → ${r?.ok === true ? "right" : r?.ok === false ? `wrong; right: ${r.right}` : "not checked"}`;
  }).join("\n");
}

const styles = StyleSheet.create({
  head: { paddingTop: 4, paddingBottom: 10, paddingRight: 12, paddingLeft: 4, gap: 8, borderBottomWidth: 1, borderColor: C.line, backgroundColor: "#141A2E" },
  book: { flexDirection: "row", alignItems: "center", gap: 6, height: 40, paddingHorizontal: 12, borderRadius: R.pill, borderWidth: 1, borderColor: C.edge, backgroundColor: C.surface },
  chip: { paddingHorizontal: 14, paddingVertical: 6, minHeight: 44, justifyContent: "center", borderRadius: R.pill, borderWidth: 1, borderColor: C.edge, backgroundColor: C.surface, alignItems: "center", maxWidth: 280 },
  composer: { flexDirection: "row", gap: 8, alignItems: "flex-end", paddingHorizontal: 12, paddingTop: 10 },
  input: { flex: 1, minHeight: 48, maxHeight: 120, borderRadius: 24, borderWidth: 1, borderColor: C.edge, backgroundColor: C.surface, color: C.text,
    fontFamily: F.regular, fontSize: S.md, paddingHorizontal: 16, paddingTop: 13, paddingBottom: 13 },
  go: { minHeight: 48, maxWidth: "58%", borderRadius: 24, backgroundColor: C.accent, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 18 },
  fresh: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 14, minHeight: 36, borderRadius: R.pill, backgroundColor: C.accent },
});

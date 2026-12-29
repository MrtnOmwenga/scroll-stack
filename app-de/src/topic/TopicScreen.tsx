// One topic from Lesen & Hören (topics.ts on the PC), full screen. Four parts, from understanding to speaking, in
// tabs he can open in any order (the default order is the tabs' order):
//   Szene        the scene line by line (tap a line to hear it, words tappable), its key words, then a talk about it
//                with the tutor (picture talk); missing words as <English>
//   Geschichte   a story in the same place, as listening first (3 passes, like the lesson's clips: hear it with the
//                text hidden, then read along with the line lit up, then once more without), then 3 questions
//   Übersetzen   4 sentences from his life, English → German, checked like the lesson's typed answers
//   Gespräch     a role-play: the tutor plays someone in the scene (the conductor, the stallholder), he has a goal
// One button next to the box, as in the lesson chat: it sends what's typed (a message, or answers + a note), and with
// nothing typed it's the way on ("Let's talk", "Weiter: Geschichte", "Neue Runde"). Talks go into the one tutor
// thread on the PC, with the scene as context.
// Redesign (29 Dec): the box moves with the keyboard; the button always says what it does; translations turn into
// their result in place; the story player has labelled passes, karaoke in "Mit Text" (each word lights up as it's
// spoken) and shadowing in "Ohne Text" (say each line yourself and compare); questions wait while the text is shown.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, StyleSheet, TextInput, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardStickyView, type KeyboardAwareScrollViewRef } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "../components/T";
import { Tap } from "../components/Tap";
import { CardView } from "../learn/cards";
import { EnToggle, Karaoke, SpeakIcon, SpeedToggle, useSay } from "../learn/cards/common";
import { Shadow } from "../learn/Shadow";
import { en } from "../lib/prefs";
import { DeText } from "../learn/DeText";
import { api, clientId } from "../lib/api";
import { checkAnswer } from "../lib/bundle";
import { sfx } from "../lib/sfx";
import { isSlow, pause, prefetch, resume, say, stop, type PlayState } from "../lib/sound";
import type { Served, Topic, TopicPart } from "../lib/types";
import { A, C, F, R, S } from "../theme";
import { Appear, Label, MeBubble, Rich, TutorBubble, Typing } from "../tutor/Bubbles";
import { GroupCard, WordsCard, type Row } from "../tutor/Exercise";
import { notesMessage, splitNotes } from "../tutor/flow";

const TABS: { part: TopicPart; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { part: "scene", label: "Szene", icon: "image-outline" },
  { part: "story", label: "Geschichte", icon: "book-outline" },
  { part: "translate", label: "Übersetzen", icon: "swap-horizontal-outline" },
  { part: "talk", label: "Gespräch", icon: "chatbubbles-outline" },
];
type Msg = { me: boolean; text: string; role?: string };

export function TopicScreen({ start, onExit }: { start: Topic | string; onExit: () => void }) {
  const [t, setT] = useState<Topic | null>(typeof start === "string" ? null : start);
  const [error, setError] = useState<string | null>(null);
  const [set, setSet] = useState(0);
  const [part, setPart] = useState<TopicPart>("scene");
  const [chats, setChats] = useState<Record<string, Msg[]>>({});
  const [answers, setAnswers] = useState<Record<string, boolean>>({}); // story questions: `${set}:${i}` → right?
  const [rows, setRows] = useState<Record<number, Row[]>>({}); // translation feedback per set
  const [draft, setDraft] = useState<string[]>([]);
  const [jump, setJump] = useState(0);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [roundError, setRoundError] = useState(false); // a new round couldn't be written (shown, with "Nochmal")
  const [storyPass, setStoryPass] = useState(0);
  const [blockH, setBlockH] = useState(80);
  const scroll = useRef<KeyboardAwareScrollViewRef>(null);
  const insets = useSafeAreaInsets();

  // open: the first set with something left, at its first part not done
  const begin = (x: Topic) => {
    setT(x);
    const sets = x.progress.sets;
    let s = sets.findIndex((p) => TABS.some((tb) => !p[tb.part]));
    if (s === -1) s = sets.length - 1;
    setSet(s);
    setPart(TABS.find((tb) => !sets[s]?.[tb.part])?.part ?? "scene");
  };
  useEffect(() => {
    if (typeof start === "string") api.topic(start).then(begin).catch(() => setError("Can't reach the PC to open this topic."));
    else begin(start);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once
  }, []);

  useEffect(() => () => stop(), []);

  const key = `${set}:${part}`;
  const chat = chats[key] ?? [];
  useEffect(() => { setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 120); }, [chat.length, typing, rows]);
  useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: false }); setDraft([]); setJump(0); stop(); }, [part, set]);

  const cur = t?.sets[set];
  const questions: Served[] = useMemo(() => (cur ? cur.story.questions.map((q, i) => ({ id: `${t!.id}-${set}-q${i}`, type: "mcq", q: q.q,
    options: q.options, answer: q.answer, meta: { kind: "practice" } }) as Served) : []), [cur, t, set]);
  const items: Served[] = useMemo(() => (cur ? cur.translate.items.map((x, i) => ({ id: `${t!.id}-${set}-t${i}`, type: "type",
    prompt: `${x.en}\n(${x.hint})`, answer: [x.answer], meta: { kind: "practice" } }) as Served) : []), [cur, t, set]);

  if (!t || !cur) {
    return (
      <View style={{ flex: 1 }}>
        <Head onClose={onExit} />
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
          {error ? <T style={{ textAlign: "center" }}>{error}</T> : <ActivityIndicator color={C.accent} size="large" />}
        </View>
      </View>
    );
  }
  const done = t.progress.sets[set] ?? { scene: false, story: false, translate: false, talk: false };

  const markDone = (p: TopicPart) => {
    if (done[p]) return;
    api.topicDone(t.id, set, p);
    // functional: called from replies that arrive later, when t may have changed meanwhile
    setT((x) => x && { ...x, progress: { ...x.progress, sets: x.progress.sets.map((y, i) => (i === set ? { ...y, [p]: true } : y)) } });
  };

  const context = (p: TopicPart) => {
    const scene = `Topic "${t.title}" (${t.placeEn}). The scene:\n${t.scene.text}\nKey words: ${t.scene.words.map((w) => `${w.de} = ${w.en}`).join(", ")}`;
    if (p === "scene") return `${scene}\n\nPicture talk about this scene (see "Scenes on request" in who you are): 1–2 easy questions at a time in German, react to his answers, add a small twist now and then. <English> words in his messages: give the German (der/die/das + plural, verbs flagged) and fix his sentence with the changes in **bold**.`;
    if (p === "talk") return `${scene}\n\nROLE-PLAY. You are ${cur.talk.role} (${cur.talk.roleEn}). His goal: ${cur.talk.goal}.\nStay in role: answer as ${cur.talk.role} in short, easy German (1–3 sentences), natural and a little lively. Then, only if his last message had mistakes, one line starting with "✏️" giving his sentence corrected (changes in **bold**); <English> words go there too, in German. When his goal is reached, end the scene in role, then write "🎬 Geschafft!" and two short lines of feedback in English.`;
    if (p === "story") return `${scene}\n\nHe's reading this story:\n${cur.story.text}\nAnswer his question about it.`;
    return `${scene}\n\nHe's translating these sentences:\n${cur.translate.items.map((x, i) => `${i + 1}. ${x.en} (model: ${x.answer})`).join("\n")}`;
  };

  const push = (k: string, m: Msg) => setChats((c) => ({ ...c, [k]: [...(c[k] ?? []), m] }));
  const ask = async (body: string, p: TopicPart = part, extra = "") => {
    const k = `${set}:${p}`;
    setTyping(true);
    try {
      const r = await api.frag({ main: true, body, context: context(p) + extra, clientId: clientId() });
      push(k, { me: false, text: r.reply, role: p === "talk" ? cur.talk.role : undefined });
      const mine = (chats[k] ?? []).filter((m) => m.me).length + 1;
      if (p === "scene" && mine >= 3) markDone("scene");
      if (p === "talk" && (r.reply.includes("🎬") || mine >= 6)) markDone("talk");
    } catch {
      push(k, { me: false, text: "I can't reach the PC right now. Try again when it's back." });
    } finally {
      setTyping(false);
    }
  };

  const say = (body: string) => { push(key, { me: true, text: body }); ask(body); };

  const checkTranslation = async (given: string[], typed: string) => {
    const split = given.map((g) => splitNotes(g));
    given = split.map((x) => x.answer);
    const note = [typed, notesMessage(split.map((x, i) => ({ n: i + 1, notes: x.notes })))].filter(Boolean).join("\n\n");
    setBusy("checking");
    Keyboard.dismiss();
    const r: Row[] = await Promise.all(items.map(async (c, i): Promise<Row> => {
      const g = given[i] ?? "";
      const model = cur.translate.items[i].answer;
      if (!g) return { n: i + 1, ok: false, mine: "", right: model };
      try {
        const v = await checkAnswer({ prompt: cur.translate.items[i].en, answer: [model], given: g });
        return { n: i + 1, ok: v.correct, mine: g, right: v.correct ? g : v.corrected || model, why: v.correct ? undefined : v.feedback };
      } catch {
        return { n: i + 1, ok: null, mine: g, right: model };
      }
    }));
    setBusy(null);
    setRows((x) => ({ ...x, [set]: r }));
    sfx(r.every((x) => x.ok) ? "right" : "wrong");
    markDone("translate");
    if (note) {
      push(`${set}:translate`, { me: true, text: note });
      ask(note, "translate", `\n\nHis answers:\n${r.map((x) => `${x.n}. ${x.mine || "(nothing)"} → ${x.ok ? "right" : `wrong; right: ${x.right}`}`).join("\n")}`);
    }
  };

  // ---------- the one button ----------
  const translating = part === "translate" && !rows[set];
  const filled = draft.some((x) => x?.trim());
  const nextTab = TABS[TABS.findIndex((x) => x.part === part) + 1];
  const allDone = TABS.every((x) => done[x.part]);
  const goOn: { label: string; run: () => void } | null = text.trim() || (translating && filled) ? null
    : part === "scene" && !chat.length ? { label: "Let's talk", run: () => { push(key, { me: true, text: "Lass uns über die Szene sprechen!" }); ask("Let's talk about this scene. Start with an easy question."); } }
    : part === "talk" && !chat.length ? null
    : nextTab ? { label: `Weiter: ${nextTab.label}`, run: () => { if (part === "scene") markDone("scene"); setPart(nextTab.part); } }
    : allDone || done.talk ? { label: set + 1 < t.sets.length ? `Runde ${set + 2}` : "Neue Runde hier", run: () => newSet() }
    : null;
  const send = () => {
    const b = text.trim();
    if (translating && filled) {
      if (draft.length < items.length || draft.some((x) => !x?.trim())) { setJump((j) => j + 1); return; }
      setText("");
      return checkTranslation(draft.map((x) => x.trim()), b);
    }
    if (b) { setText(""); say(b); return; }
    goOn?.run();
  };
  const newSet = async () => {
    if (set + 1 < t.sets.length) { setSet(set + 1); setPart("story"); return; }
    setBusy("more");
    setRoundError(false);
    try {
      const x = await api.topicMore(t.id);
      setT(x);
      setSet(x.sets.length - 1);
      setPart("story");
    } catch {
      setRoundError(true); // shown under the content, with "Nochmal" (it used to be set but never shown)
    } finally {
      setBusy(null);
    }
  };

  // ---------- drawing ----------
  const chatView = (
    <>
      {chat.map((m, i) => (
        <Appear key={i}>
          {m.me ? <MeBubble text={m.text} /> : (
            <TutorBubble>
              {m.role ? <Label color={A.ask.fg}>{m.role}</Label> : null}
              <Rich text={m.text} />
            </TutorBubble>
          )}
        </Appear>
      ))}
      {typing ? <Typing /> : null}
    </>
  );

  return (
    <View style={{ flex: 1 }}>
      <Head onClose={() => { stop(); Keyboard.dismiss(); onExit(); }} title={`${t.emoji}  ${t.title}`} sub={t.placeEn}
        sets={t.sets.length} set={set} onSet={(i) => { setSet(i); setPart("story"); }} />
      <View style={styles.tabs}>
        {TABS.map((x) => {
          const on = x.part === part;
          return (
            <Tap key={x.part} onPress={() => setPart(x.part)} label={x.label} style={[styles.tab, on && { backgroundColor: C.ink }]}>
              <Ionicons name={done[x.part] ? "checkmark-circle" : x.icon} size={16} color={done[x.part] ? C.accent : on ? C.text : C.muted} />
              <T numberOfLines={1} style={{ fontSize: S.xs, lineHeight: 16, fontFamily: on ? F.semibold : F.regular, color: on ? C.text : C.muted }}>{x.label}</T>
            </Tap>
          );
        })}
      </View>

      <KeyboardAwareScrollView ref={scroll} style={{ flex: 1 }} bottomOffset={blockH + 12} contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 20 }}
        keyboardShouldPersistTaps="handled">
        {part === "scene" ? (
          <>
            <Lines text={t.scene.text} en={t.scene.en} />
            <View style={styles.card}><WordsCard words={t.scene.words} added={false} /></View>
            {chatView}
          </>
        ) : part === "story" ? (
          <>
            <T v="title">{cur.story.title}</T>
            <StoryListen key={`story-${set}`} text={cur.story.text} en={cur.story.en} heardBefore={done.story} onPass={setStoryPass} />
            <Label>Fragen{en(" · questions") ?? ""}</Label>
            {/* not while the text is shown: answer from what you heard (design review) */}
            {storyPass === 1 && !questions.every((_, j) => answers[`${set}:${j}`] !== undefined) ? (
              <T v="small">The questions come back when the text is hidden again: answer from what you heard.</T>
            ) : questions.map((q, i) => (
              <View key={q.id} style={styles.card}>
                <CardView card={q} done={answers[`${set}:${i}`] !== undefined} onAnswer={(ok) => {
                  sfx(ok ? "right" : "wrong");
                  const a = { ...answers, [`${set}:${i}`]: ok };
                  setAnswers(a);
                  if (questions.every((_, j) => a[`${set}:${j}`] !== undefined)) markDone("story");
                }} />
              </View>
            ))}
            {chatView}
          </>
        ) : part === "translate" ? (
          <>
            <T color={C.muted}>{cur.translate.intro}</T>
            <View style={styles.card}>
              {/* the card turns into its result in place */}
              <GroupCard key={`tr-${set}`} cards={items} label={`Auf Deutsch · ${items.length} Sätze`} done={!!rows[set] || busy === "checking"}
                rows={rows[set]} title={rows[set] ? `${rows[set].filter((x) => x.ok).length} von ${rows[set].length} richtig` : undefined}
                onMark={(n, ok) => setRows((x) => ({ ...x, [set]: x[set].map((r) => (r.n === n ? { ...r, ok } : r)) }))}
                onChange={setDraft} onFocusInput={() => {}} jump={jump}
                onReady={() => { const b = text.trim(); setText(""); checkTranslation(draft.map((x) => x?.trim() ?? ""), b); }} />
            </View>
            {busy === "checking" ? <Typing /> : null}
            {chatView}
          </>
        ) : (
          <>
            <View style={[styles.card, { gap: 6 }]}>
              <Label color={A.ask.fg}>Dein Ziel{en(" · your goal") ?? ""}</Label>
              <T>{cur.talk.goal}</T>
              <T v="small" color={C.muted}>You&apos;re talking to {cur.talk.roleEn}. Missing a word? Write it as {"<English>"}.</T>
            </View>
            <TutorBubble>
              <Label color={A.ask.fg}>{cur.talk.role}</Label>
              <DeText>{cur.talk.opener}</DeText>
            </TutorBubble>
            {chatView}
          </>
        )}
        {busy === "more" ? (
          <View style={{ gap: 6 }}><Typing /><T v="small" color={C.muted}>Writing a new round in this scene: a story, sentences, a role-play. About 30 seconds.</T></View>
        ) : null}
        {roundError ? (
          <View style={[styles.card, { flexDirection: "row", alignItems: "center", gap: 10 }]}>
            <Ionicons name="alert-circle-outline" size={20} color={C.bad} />
            <T v="small" color={C.text} style={{ flex: 1 }}>The tutor couldn&apos;t write a new round just now.</T>
            <Tap onPress={newSet} style={{ minHeight: 44, paddingHorizontal: 14, justifyContent: "center", borderRadius: R.pill, borderWidth: 1, borderColor: C.edge }}>
              <T style={{ fontFamily: F.semibold, fontSize: S.sm, lineHeight: 19 }}>Nochmal</T>
            </Tap>
          </View>
        ) : null}
      </KeyboardAwareScrollView>

      <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
        <View onLayout={(e) => setBlockH(e.nativeEvent.layout.height)} style={[styles.composer, { backgroundColor: C.ink }]}>
          <TextInput value={text} onChangeText={setText} multiline placeholderTextColor={C.faint}
            placeholder={part === "talk" ? "Deine Antwort …" : translating ? "Notiz oder Frage dazu …" : "Frag oder antworte …"} style={styles.input} />
          {/* the button always says what it does */}
          {(() => {
            const can = !busy && (!!goOn || !!text.trim() || (translating && filled));
            const label = goOn && !busy ? goOn.label : translating && filled ? `Prüfen ${draft.filter((x) => x?.trim()).length}/${items.length}` : "Senden";
            return (
              <Tap onPress={send} disabled={!can} label={label} style={[styles.go, !can && { opacity: 0.4 }]}>
                <T numberOfLines={1} style={{ fontFamily: F.bold, fontSize: S.md, lineHeight: 20, color: C.onAccent, flexShrink: 1 }}>{label}</T>
                <Ionicons name={goOn && !busy ? "arrow-forward" : translating && filled ? "checkmark" : "send"} size={17} color={C.onAccent} />
              </Tap>
            );
          })()}
        </View>
      </KeyboardStickyView>
    </View>
  );
}

function Head({ onClose, title, sub, sets = 1, set = 0, onSet }: { onClose: () => void; title?: string; sub?: string; sets?: number; set?: number; onSet?: (i: number) => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingRight: 12, paddingLeft: 4, paddingTop: 4, paddingBottom: 8, backgroundColor: "#141A2E" }}>
      <Tap onPress={onClose} label="Zurück" style={{ width: 48, height: 48, borderRadius: 24, justifyContent: "center", alignItems: "center" }}>
        <Ionicons name="close" size={26} color={C.muted} />
      </Tap>
      <View style={{ flex: 1 }}>
        {title ? <T style={{ fontFamily: F.bold, fontSize: S.body, lineHeight: 22 }} numberOfLines={1}>{title}</T> : null}
        {sub ? <T v="meta" numberOfLines={1}>{sub}</T> : null}
      </View>
      {sets > 1 ? (
        <View style={{ flexDirection: "row", gap: 4 }}>
          {Array.from({ length: sets }, (_, i) => (
            <Tap key={i} onPress={() => onSet?.(i)} label={`Runde ${i + 1}`} size={{ w: 34, h: 34 }} style={{ width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center",
              backgroundColor: i === set ? C.accent : C.raised }}>
              <T style={{ fontFamily: F.semibold, fontSize: S.sm, lineHeight: 19, color: i === set ? C.onAccent : C.text }}>{i + 1}</T>
            </Tap>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** German text line by line: tap the speaker to hear a line; every word tappable; the English on request. */
function Lines({ text, en }: { text: string; en: string }) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  return (
    <View style={[styles.card, { gap: 10 }]}>
      {lines.map((l, i) => <Line key={i} text={l} />)}
      <EnToggle en={en} />
    </View>
  );
}
function Line({ text }: { text: string }) {
  const { state, speak } = useSay();
  return (
    <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
      <Tap onPress={() => speak(text.slice(0, 300))} label="Anhören" size={{ w: 28, h: 28 }} style={{ paddingTop: 3, width: 28, alignItems: "center" }}><SpeakIcon state={state} size={18} /></Tap>
      <View style={{ flex: 1 }}>{state === "playing" ? <Karaoke text={text.slice(0, 300)} /> : <DeText style={{ fontSize: S.body, lineHeight: 25 }}>{text}</DeText>}</View>
    </View>
  );
}

const PASSES = [
  { title: "Erst hören", en: "listen first, no text" },
  { title: "Mit Text", en: "read along; tap a line to hear it from there" },
  { title: "Ohne Text", en: "once more, just listening; say each line after it if you like" },
];

/** The story as a listening exercise: the lines are played one after another (each made once on the PC, then kept).
 *  Three labelled passes; in "Mit Text" the line being read lights up word by word; in "Ohne Text" he can switch on
 *  Nachsprechen (shadowing): the player stops after each line, he says it himself and compares. */
function StoryListen({ text, en: english, heardBefore, onPass }: { text: string; en: string; heardBefore: boolean; onPass?: (p: number) => void }) {
  const lines = useMemo(() => text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => l.slice(0, 300)), [text]);
  const [pass, setPass] = useState(heardBefore ? 1 : 0);
  const [state, setState] = useState<PlayState>("idle");
  const [at, setAt] = useState<number | null>(null); // the line playing (or paused)
  const [shadow, setShadow] = useState(false);
  const [waiting, setWaiting] = useState<number | null>(null); // shadowing: the line just heard, his turn
  const run = useRef(0); // each start/jump/stop is a new run; an older run's "finished" mustn't move on
  const shadowing = useRef(false);
  shadowing.current = shadow && pass === 2;
  useEffect(() => () => { run.current++; stop(); }, []);
  useEffect(() => { onPass?.(pass); }, [pass, onPass]);

  const playFrom = (i: number) => {
    const me = ++run.current;
    setWaiting(null);
    if (i >= lines.length) { stop(); setAt(null); setState("idle"); return; }
    setAt(i);
    if (i + 1 < lines.length) prefetch(lines[i + 1]);
    say(lines[i], (s) => {
      if (run.current !== me) return;
      if (s === "idle") {
        if (shadowing.current) { setState("idle"); setWaiting(i); return; } // his turn to say it
        playFrom(i + 1); // this line ended: the next one
      } else setState(s);
    }, isSlow() ? 0.8 : 1).catch(() => { if (run.current === me) { setState("idle"); setAt(null); } });
  };
  const halt = () => { run.current++; stop(); setAt(null); setWaiting(null); setState("idle"); };
  const main = () => {
    if (state === "playing") pause();
    else if (state === "paused") resume();
    else if (state === "loading") halt();
    else if (waiting !== null) playFrom(waiting + 1);
    else playFrom(0);
  };
  const go = (p: number) => { halt(); setPass(p); };
  const on = at !== null;

  return (
    <View style={[styles.card, { gap: 12 }]}>
      {/* the three passes, labelled (they were three thin bars) */}
      <View style={{ flexDirection: "row", gap: 6 }}>
        {PASSES.map((x, i) => (
          <Tap key={i} onPress={() => go(i)} label={x.title} style={{ flex: 1, minHeight: 44, borderRadius: R.md, alignItems: "center", justifyContent: "center", gap: 4,
            backgroundColor: i === pass ? C.accent + "22" : "transparent", borderWidth: 1, borderColor: i === pass ? C.accent : C.line }}>
            <View style={{ width: "70%", height: 4, borderRadius: 2, backgroundColor: i <= pass ? C.accent : C.line }} />
            <T numberOfLines={1} style={{ fontSize: S.xs, lineHeight: 16, fontFamily: i === pass ? F.semibold : F.regular, color: i === pass ? C.text : C.muted }}>{i + 1} · {x.title}</T>
          </Tap>
        ))}
      </View>
      {en(PASSES[pass].en) ? <T v="small">{PASSES[pass].en}</T> : null}

      {/* the player: the same look as the lesson's (round button, then the line controls, then the speed) */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: R.lg, backgroundColor: C.raised }}>
        <Tap onPress={main} label={state === "playing" ? "Pause" : "Anhören"}
          style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.accent, alignItems: "center", justifyContent: "center" }}>
          {state === "loading" && !on ? <ActivityIndicator size="small" color={C.onAccent} />
            : <Ionicons name={state === "playing" ? "pause" : "play"} size={22} color={C.onAccent} style={state === "playing" ? undefined : { marginLeft: 2 }} />}
        </Tap>
        {on ? (
          <>
            <Tap onPress={() => playFrom(Math.max(0, (at ?? 0) - 1))} label="Ein Satz zurück" style={styles.icon}>
              <Ionicons name="play-skip-back" size={20} color={C.accent} />
            </Tap>
            <Tap onPress={() => playFrom((at ?? 0) + 1)} label="Nächster Satz" style={styles.icon}>
              <Ionicons name="play-skip-forward" size={20} color={C.accent} />
            </Tap>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: "row", gap: 3 }}>
                {lines.map((_, i) => <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= (at ?? -1) ? C.accent : C.line }} />)}
              </View>
              <T v="meta">Satz {(at ?? 0) + 1} / {lines.length}{state === "loading" ? " · lädt …" : ""}</T>
            </View>
            <Tap onPress={halt} label="Stopp" style={styles.icon}><Ionicons name="stop" size={18} color={C.muted} /></Tap>
          </>
        ) : (
          <T style={{ fontFamily: F.bold, flex: 1 }}>{pass === 0 ? "Anhören" : "Nochmal anhören"} <T v="meta">· {lines.length} Sätze</T></T>
        )}
        <SpeedToggle />
      </View>

      {pass === 1 ? (
        <View style={{ gap: 4 }}>
          {lines.map((l, i) => (
            <Tap key={i} quiet onPress={() => playFrom(i)} style={{ padding: 6, borderRadius: R.sm, backgroundColor: at === i ? C.accent + "1F" : "transparent" }}>
              {at === i && (state === "playing" || state === "paused") ? <Karaoke text={l} /> : <DeText style={{ fontSize: S.body, lineHeight: 25 }}>{l}</DeText>}
            </Tap>
          ))}
          <View style={{ padding: 6 }}><EnToggle en={english} /></View>
        </View>
      ) : null}
      {pass === 2 ? (
        <View style={{ gap: 10 }}>
          <Tap onPress={() => setShadow((x) => !x)} label="Nachsprechen" style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}>
            <Ionicons name={shadow ? "checkbox" : "square-outline"} size={22} color={shadow ? C.accent : C.muted} />
            <T style={{ flex: 1 }}>Nachsprechen <T v="small">· stop after each line and say it yourself</T></T>
          </Tap>
          {shadow && waiting !== null ? (
            <>
              <Shadow line={lines[waiting]} />
              <Tap onPress={() => playFrom(waiting + 1)} style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 }}>
                <T style={{ fontFamily: F.semibold, color: C.accent }}>{waiting + 1 < lines.length ? "Nächster Satz" : "Fertig"}</T>
                <Ionicons name="arrow-forward" size={16} color={C.accent} />
              </Tap>
            </>
          ) : null}
          {!shadow ? <T v="small">Hörst du jetzt mehr als beim ersten Mal?</T> : null}
        </View>
      ) : null}

      {pass < 2 ? (
        <Tap onPress={() => go(pass + 1)} style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, alignSelf: "flex-start" }}>
          <T style={{ fontFamily: F.semibold, color: C.accent }}>{pass === 0 ? "Jetzt mit Text" : "Ohne Text nochmal"}</T>
          <Ionicons name="arrow-forward" size={16} color={C.accent} />
        </Tap>
      ) : (
        <Tap onPress={() => go(1)} quiet style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}><T v="small" color={C.muted}>Text wieder zeigen</T></Tap>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", gap: 4, padding: 4, marginHorizontal: 12, marginBottom: 6, borderRadius: R.md, backgroundColor: C.raised },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 2, paddingVertical: 6, minHeight: 48, borderRadius: R.sm },
  card: { padding: 14, borderRadius: R.lg, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, gap: 10 },
  composer: { flexDirection: "row", gap: 8, alignItems: "flex-end", paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10 },
  input: { flex: 1, minHeight: 48, maxHeight: 120, borderRadius: 24, borderWidth: 1, borderColor: C.edge, backgroundColor: C.surface, color: C.text,
    fontFamily: F.regular, fontSize: S.md, paddingHorizontal: 16, paddingTop: 13, paddingBottom: 13 },
  go: { minHeight: 48, maxWidth: "58%", borderRadius: 24, backgroundColor: C.accent, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 18 },
  icon: { width: 40, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 20 },
});

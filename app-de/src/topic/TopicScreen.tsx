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
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance } from "react-native";
import { T } from "../components/T";
import { CardView } from "../learn/cards";
import { EnToggle, SpeakIcon, SpeedToggle, useSay } from "../learn/cards/common";
import { DeText } from "../learn/DeText";
import { api, clientId } from "../lib/api";
import { checkAnswer } from "../lib/bundle";
import { sfx } from "../lib/sfx";
import { isSlow, pause, prefetch, resume, say, stop, type PlayState } from "../lib/sound";
import type { Served, Topic, TopicPart } from "../lib/types";
import { A, C, F, R } from "../theme";
import { Appear, Label, MeBubble, Rich, TutorBubble, Typing } from "../tutor/Bubbles";
import { FeedbackCard, GroupCard, WordsCard, type Row } from "../tutor/Exercise";
import { notesMessage, splitNotes } from "../tutor/flow";
import { fitAbove } from "../lib/keyboard";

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
  const [keyboard, setKeyboard] = useState(0);
  const composerBox = useRef<ComponentRef<typeof View>>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const kb = useRef({ top: 0, composerH: 70, scrollY: 0 }).current;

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

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => {
      setKeyboard(e.endCoordinates.height); kb.top = e.endCoordinates.screenY; setTimeout(ensureVisible, 180);
      fitAbove(composerBox.current, e.endCoordinates.screenY, e.endCoordinates.height, setKeyboard);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => { setKeyboard(0); kb.top = 0; });
    return () => { show.remove(); hide.remove(); stop(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once; ensureVisible only reads refs
  }, []);
  function ensureVisible() {
    const input = TextInput.State.currentlyFocusedInput();
    if (!input || !kb.top) return;
    input.measureInWindow((_x, y, _w, h) => {
      const over = y + h - (kb.top - kb.composerH - 12);
      if (over > 0) scroll.current?.scrollTo({ y: kb.scrollY + over, animated: true });
    });
  }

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
    try {
      const x = await api.topicMore(t.id);
      setT(x);
      setSet(x.sets.length - 1);
      setPart("story");
    } catch {
      setError("The tutor couldn't write a new round just now.");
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
              {m.role ? <Label color={A.ask.fg}>{m.role.toUpperCase()}</Label> : null}
              <Rich text={m.text} />
            </TutorBubble>
          )}
        </Appear>
      ))}
      {typing ? <Typing /> : null}
    </>
  );

  return (
    <View style={{ flex: 1, paddingBottom: keyboard }}>
      <Head onClose={() => { stop(); Keyboard.dismiss(); onExit(); }} title={`${t.emoji}  ${t.title}`} sub={t.placeEn}
        sets={t.sets.length} set={set} onSet={(i) => { setSet(i); setPart("story"); }} />
      <View style={styles.tabs}>
        {TABS.map((x) => {
          const on = x.part === part;
          return (
            <Pressable key={x.part} onPress={() => setPart(x.part)} style={[styles.tab, on && { backgroundColor: C.ink }]}>
              <Ionicons name={done[x.part] ? "checkmark-circle" : x.icon} size={16} color={done[x.part] ? C.accent : on ? C.text : C.muted} />
              <T numberOfLines={1} style={{ fontSize: 12, fontFamily: on ? F.semibold : F.regular, color: on ? C.text : C.muted }}>{x.label}</T>
            </Pressable>
          );
        })}
      </View>

      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 20 }} keyboardShouldPersistTaps="handled"
        onScroll={(e) => { kb.scrollY = e.nativeEvent.contentOffset.y; }} scrollEventThrottle={50}>
        {part === "scene" ? (
          <>
            <Lines text={t.scene.text} en={t.scene.en} />
            <View style={styles.card}><WordsCard words={t.scene.words} added={false} /></View>
            {chatView}
          </>
        ) : part === "story" ? (
          <>
            <T v="title">{cur.story.title}</T>
            <StoryListen key={`story-${set}`} text={cur.story.text} en={cur.story.en} heardBefore={done.story} />
            <Label>FRAGEN · QUESTIONS</Label>
            {questions.map((q, i) => (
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
              <GroupCard key={`tr-${set}`} cards={items} label={`AUF DEUTSCH · ${items.length} SÄTZE`} done={!!rows[set] || busy === "checking"}
                onChange={setDraft} onFocusInput={() => setTimeout(ensureVisible, 120)} jump={jump}
                onReady={() => { const b = text.trim(); setText(""); checkTranslation(draft.map((x) => x?.trim() ?? ""), b); }} />
            </View>
            {busy === "checking" ? <Typing /> : null}
            {rows[set] ? (
              <View style={styles.card}>
                <FeedbackCard title={`${rows[set].filter((x) => x.ok).length} VON ${rows[set].length} RICHTIG`} rows={rows[set]}
                  onMark={(n, ok) => setRows((x) => ({ ...x, [set]: x[set].map((r) => (r.n === n ? { ...r, ok } : r)) }))} />
              </View>
            ) : null}
            {chatView}
          </>
        ) : (
          <>
            <View style={[styles.card, { gap: 6 }]}>
              <Label color={A.ask.fg}>DEIN ZIEL · YOUR GOAL</Label>
              <T>{cur.talk.goal}</T>
              <T v="small" color={C.muted}>You&apos;re talking to {cur.talk.roleEn}. Missing a word? Write it as {"<English>"}.</T>
            </View>
            <TutorBubble>
              <Label color={A.ask.fg}>{cur.talk.role.toUpperCase()}</Label>
              <DeText>{cur.talk.opener}</DeText>
            </TutorBubble>
            {chatView}
          </>
        )}
        {busy === "more" ? (
          <View style={{ gap: 6 }}><Typing /><T v="small" color={C.muted}>Writing a new round in this scene: a story, sentences, a role-play. About 30 seconds.</T></View>
        ) : null}
      </ScrollView>

      <View ref={composerBox} onLayout={(e) => { kb.composerH = e.nativeEvent.layout.height; }} style={styles.composer}>
        <TextInput value={text} onChangeText={setText} multiline placeholderTextColor={C.faint}
          placeholder={part === "talk" ? "Your answer, auf Deutsch …" : translating ? "Add a note or question …" : "Ask or answer …"} style={styles.input} />
        {goOn && !busy ? (
          <Pressable onPress={send} style={({ pressed }) => [styles.go, pressed && { opacity: 0.85 }]}>
            <T numberOfLines={1} style={{ fontFamily: F.bold, fontSize: 15, color: C.onAccent, flexShrink: 1 }}>{goOn.label}</T>
            <Ionicons name="arrow-forward" size={18} color={C.onAccent} />
          </Pressable>
        ) : (
          <Pressable onPress={send} disabled={!!busy || !(text.trim() || (translating && filled))} accessibilityLabel="Senden"
            style={[styles.send, (!!busy || !(text.trim() || (translating && filled))) && { opacity: 0.4 }]}>
            <Ionicons name="arrow-forward" size={20} color={C.onAccent} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

function Head({ onClose, title, sub, sets = 1, set = 0, onSet }: { onClose: () => void; title?: string; sub?: string; sets?: number; set?: number; onSet?: (i: number) => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingRight: 12, paddingLeft: 4, paddingTop: 4, paddingBottom: 8, backgroundColor: "#141A2E" }}>
      <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Zurück · back" style={{ width: 40, height: 40, justifyContent: "center", alignItems: "center" }}>
        <Ionicons name="close" size={26} color={C.muted} />
      </Pressable>
      <View style={{ flex: 1 }}>
        {title ? <T style={{ fontFamily: F.bold, fontSize: 17 }} numberOfLines={1}>{title}</T> : null}
        {sub ? <T v="meta" numberOfLines={1}>{sub}</T> : null}
      </View>
      {sets > 1 ? (
        <View style={{ flexDirection: "row", gap: 4 }}>
          {Array.from({ length: sets }, (_, i) => (
            <Pressable key={i} onPress={() => onSet?.(i)} style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center",
              backgroundColor: i === set ? C.accent : C.raised }}>
              <T style={{ fontFamily: F.semibold, fontSize: 13, color: i === set ? C.onAccent : C.text }}>{i + 1}</T>
            </Pressable>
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
      <Pressable onPress={() => speak(text.slice(0, 300))} hitSlop={8} style={{ paddingTop: 3 }}><SpeakIcon state={state} size={18} /></Pressable>
      <View style={{ flex: 1 }}><DeText style={{ fontSize: 17, lineHeight: 25 }}>{text}</DeText></View>
    </View>
  );
}

const PASSES = [
  { title: "1 · Erst hören", en: "listen first, no text" },
  { title: "2 · Mit Text", en: "read along; tap a line to hear it from there" },
  { title: "3 · Ohne Text", en: "once more, just listening" },
];

/** The story as a listening exercise: the lines are played one after another (each made once on the PC, then kept),
 *  the line being read lights up; ⏮ goes back a line, ⏸ pauses, 1× / 0,8× as everywhere. */
function StoryListen({ text, en, heardBefore }: { text: string; en: string; heardBefore: boolean }) {
  const lines = useMemo(() => text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => l.slice(0, 300)), [text]);
  const [pass, setPass] = useState(heardBefore ? 1 : 0);
  const [state, setState] = useState<PlayState>("idle");
  const [at, setAt] = useState<number | null>(null); // the line playing (or paused)
  const run = useRef(0); // each start/jump/stop is a new run; an older run's "finished" mustn't move on
  useEffect(() => () => { run.current++; stop(); }, []);

  const playFrom = (i: number) => {
    const me = ++run.current;
    if (i >= lines.length) { stop(); setAt(null); setState("idle"); return; }
    setAt(i);
    if (i + 1 < lines.length) prefetch(lines[i + 1]);
    say(lines[i], (s) => {
      if (run.current !== me) return;
      if (s === "idle") playFrom(i + 1); // this line ended: the next one
      else setState(s);
    }, isSlow() ? 0.8 : 1).catch(() => { if (run.current === me) { setState("idle"); setAt(null); } });
  };
  const halt = () => { run.current++; stop(); setAt(null); setState("idle"); };
  const main = () => {
    if (state === "playing") pause();
    else if (state === "paused") resume();
    else if (state === "loading") halt();
    else playFrom(0);
  };
  const go = (p: number) => { halt(); setPass(p); };
  const on = at !== null;

  return (
    <View style={[styles.card, { gap: 12 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flexDirection: "row", gap: 6, flex: 1 }}>
          {PASSES.map((x, i) => (
            <Pressable key={i} onPress={() => go(i)} hitSlop={8} accessibilityLabel={x.title}
              style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= pass ? C.accent : C.line }} />
          ))}
        </View>
        <SpeedToggle />
      </View>
      <View style={{ gap: 2 }}>
        <T v="label">Hören {PASSES[pass].title}</T>
        <T v="small">{PASSES[pass].en}</T>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <Pressable onPress={main} accessibilityLabel={state === "playing" ? "Pause" : "Anhören"}
          style={({ pressed }) => [{ width: 50, height: 50, borderRadius: 25, backgroundColor: C.accent, alignItems: "center", justifyContent: "center" },
            pressed && { opacity: 0.7 }]}>
          {state === "loading" && !on ? <ActivityIndicator size="small" color={C.onAccent} />
            : <Ionicons name={state === "playing" ? "pause" : "play"} size={24} color={C.onAccent} style={state === "playing" ? undefined : { marginLeft: 2 }} />}
        </Pressable>
        {on ? (
          <>
            <Pressable onPress={() => playFrom(Math.max(0, (at ?? 0) - 1))} hitSlop={8} accessibilityLabel="Ein Satz zurück · back one line">
              <Ionicons name="play-skip-back" size={22} color={C.accent} />
            </Pressable>
            <Pressable onPress={() => playFrom((at ?? 0) + 1)} hitSlop={8} accessibilityLabel="Nächster Satz · next line">
              <Ionicons name="play-skip-forward" size={22} color={C.accent} />
            </Pressable>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: "row", gap: 3 }}>
                {lines.map((_, i) => <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= (at ?? -1) ? C.accent : C.line }} />)}
              </View>
              <T style={{ fontFamily: F.mono, fontSize: 11, color: C.muted }}>Satz {(at ?? 0) + 1} / {lines.length}{state === "loading" ? " · lädt …" : ""}</T>
            </View>
            <Pressable onPress={halt} hitSlop={8} accessibilityLabel="Stopp"><Ionicons name="stop" size={20} color={C.muted} /></Pressable>
          </>
        ) : (
          <T style={{ fontFamily: F.bold, flex: 1 }}>{pass === 0 ? "Anhören" : "Nochmal anhören"} <T v="meta">· {lines.length} Sätze</T></T>
        )}
      </View>

      {pass === 1 ? (
        <View style={{ gap: 4 }}>
          {lines.map((l, i) => (
            <Pressable key={i} onPress={() => playFrom(i)} style={{ padding: 6, borderRadius: R.sm, backgroundColor: at === i ? C.accent + "1F" : "transparent" }}>
              <DeText style={{ fontSize: 17, lineHeight: 25 }}>{l}</DeText>
            </Pressable>
          ))}
          <View style={{ padding: 6 }}><EnToggle en={en} /></View>
        </View>
      ) : null}
      {pass === 2 ? <T v="small">Hörst du jetzt mehr als beim ersten Mal? · Do you catch more than the first time?</T> : null}

      {pass < 2 ? (
        <Pressable onPress={() => go(pass + 1)} hitSlop={6} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <T style={{ fontFamily: F.semibold, color: C.accent }}>{pass === 0 ? "Jetzt mit Text · now with the text" : "Ohne Text nochmal · once more, no text"}</T>
          <Ionicons name="arrow-forward" size={16} color={C.accent} />
        </Pressable>
      ) : (
        <Pressable onPress={() => go(1)} hitSlop={6}><T v="meta" color={C.faint}>Text wieder zeigen · show the text again</T></Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", gap: 4, padding: 4, marginHorizontal: 12, marginBottom: 6, borderRadius: R.md, backgroundColor: C.raised },
  tab: { flex: 1, alignItems: "center", gap: 2, paddingVertical: 6, borderRadius: R.sm },
  card: { padding: 14, borderRadius: R.lg, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, gap: 10 },
  composer: { flexDirection: "row", gap: 8, alignItems: "flex-end", paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10 },
  input: { flex: 1, minHeight: 46, maxHeight: 120, borderRadius: 23, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, color: C.text,
    fontFamily: F.regular, fontSize: 15, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 },
  send: { width: 46, height: 46, borderRadius: 23, backgroundColor: C.accent, alignItems: "center", justifyContent: "center" },
  go: { height: 46, maxWidth: "58%", borderRadius: 23, backgroundColor: C.accent, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 18 },
});

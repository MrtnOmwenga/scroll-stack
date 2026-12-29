// Start: where the app opens (his feedback, 26 Dec: opening straight onto a card was jarring). One big card for the next
// step with what it asks of you (minutes, cards, step n of m), reviews that are due, a round to finish if one is half
// done, the way to A2, and the last mistakes. No streaks, no daily goal.
// When the PC doesn't answer, the same screen comes from the offline bundle (bundle.ts) with a banner saying so, and a
// status line at the bottom shows what the bundle still holds and how old it is.
// Design review (29 Dec): one bright card (the next step); the others are calm (neutral surface, a tinted icon), the
// offline-pack line only shows when it matters (offline, or audio still missing), English hints fade after 3 weeks.
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, View } from "react-native";
import { Button } from "../components/Button";
import { T } from "../components/T";
import { Tap } from "../components/Tap";
import { en } from "../lib/prefs";
import { bundleStatus, homeData, onBundleChange, syncBundle } from "../lib/bundle";
import { savedRound } from "../lib/offline";
import type { Home, Mode } from "../lib/types";
import { A, C, F, R, S } from "../theme";
import { SectionPills } from "./RouteMap";

const greeting = () => {
  const h = new Date().getHours();
  return h < 11 ? "Guten Morgen" : h < 17 ? "Hallo" : h < 22 ? "Guten Abend" : "Noch wach?";
};
const DAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
/** "vor 2 Std." */
const ago = (t: number) => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60_000));
  return m < 2 ? "gerade eben" : m < 60 ? `vor ${m} Min.` : m < 48 * 60 ? `vor ${Math.round(m / 60)} Std.` : `vor ${Math.round(m / 1440)} Tagen`;
};
const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

export function HomeScreen({ active, onStart, onMap }: { active: boolean; onStart: (mode: Mode | "resume") => void; onMap: () => void }) {
  const [home, setHome] = useState<Home | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [offline, setOffline] = useState(false);
  const [, setBundleTick] = useState(0);
  const saved = active ? savedRound() : null;
  const pack = bundleStatus();

  const load = useCallback(() => {
    setLoading(true);
    homeData().then((r) => { setHome(r.home); setOffline(r.offline); setError(!r.home); }).catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { if (active) load(); }, [active, load]);
  // a new bundle (or a round done from it) changes the status line, and offline also the screen itself
  useEffect(() => onBundleChange(() => setBundleTick((n) => n + 1)), []);

  const d = new Date();
  const next = home?.next;
  const lesson = home?.syllabus?.lessons.find((l) => l.lesson === next?.lesson);
  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => { load(); syncBundle(); }} tintColor={C.accent} />}>
      <View style={{ gap: 2 }}>
        <T v="meta">{DAYS[d.getDay()]}, {d.getDate()}. {MONTHS[d.getMonth()]}</T>
        <T v="display">{greeting()}, Martin!</T>
      </View>

      {offline && home ? (
        <View style={[card(C.surface), { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: C.line }]}>
          <Ionicons name="cloud-offline-outline" size={22} color={C.muted} />
          <View style={{ flex: 1 }}>
            <T v="small" color={C.text}>PC nicht erreichbar · du lernst mit dem Offline-Paket</T>
            {en("x") ? <T v="meta" color={C.faint}>PC unreachable · learning from the offline pack</T> : null}
          </View>
        </View>
      ) : null}

      {error && !home ? (
        <View style={{ padding: 16, borderRadius: R.lg, backgroundColor: C.surface, gap: 10 }}>
          <T>Keine Verbindung zum PC. Is Tailscale on?</T>
          <Button label="Nochmal" en="try again" kind="secondary" onPress={load} />
        </View>
      ) : null}
      {!home && !error ? <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} /> : null}

      {saved ? (
        <Tap onPress={() => onStart("resume")} style={[card(C.surface), { borderWidth: 1, borderColor: C.accent }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Ionicons name="play-circle" size={34} color={C.accent} />
            <View style={{ flex: 1 }}>
              <T v="heading">Weitermachen{en(" · continue") ? <T v="small"> · continue</T> : null}</T>
              <T v="small">{saved.round.title} · Karte {saved.idx + 1} von {saved.round.cards.length}</T>
            </View>
          </View>
        </Tap>
      ) : null}

      {next ? (
        <View style={{ borderRadius: 22, backgroundColor: A.next.bg, padding: 18, gap: 10 }}>
          <T style={{ fontFamily: F.semibold, fontSize: S.xs, lineHeight: 16, color: A.next.fg, opacity: 0.8 }}>Dein nächster Schritt{en(" · your next step") ?? ""}</T>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <T style={{ fontSize: S.lg, lineHeight: 27 }} importantForAccessibility="no">{lesson?.emoji ?? "📘"}</T>
            <T style={{ fontFamily: F.semibold, fontSize: S.sm, lineHeight: 19, color: C.onAccent, flex: 1 }} numberOfLines={1}>
              Lektion {next.lesson} · {next.section} · {next.sectionTitle}
            </T>
          </View>
          <T style={{ fontFamily: F.bold, fontSize: S.lg, lineHeight: 27, color: C.onAccent }}>{next.title}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <Chip text={next.label} />
            <Chip text={`ca. ${next.minutes} Min.`} icon="time-outline" />
            <Chip text={`${next.cards} Karten`} icon="layers-outline" />
          </View>
          <View style={{ flexDirection: "row", gap: 3, marginTop: 2 }}>
            {Array.from({ length: next.of }, (_, i) => (
              <View key={i} style={{ flex: 1, height: 6, borderRadius: 3,
                backgroundColor: i < next.no - 1 ? C.onAccent : i === next.no - 1 ? "rgba(10,11,15,.45)" : "rgba(10,11,15,.15)" }} />
            ))}
          </View>
          <T style={{ fontSize: S.sm, lineHeight: 19, color: C.onAccent, opacity: 0.85 }}>
            Schritt {next.no} von {next.of}{home && home.sectionMinutes > next.minutes ? ` · noch ca. ${home.sectionMinutes} Min. für Teil ${next.section}` : ""}
          </T>
          <Tap onPress={() => onStart("new")} label="Los geht's" style={{ minHeight: 52, borderRadius: 14, backgroundColor: C.onAccent,
            alignItems: "center", justifyContent: "center", marginTop: 4 }}>
            <T style={{ fontFamily: F.bold, fontSize: S.body, lineHeight: 22, color: C.accent }}>Los geht&apos;s</T>
          </Tap>
          {home?.after ? (
            <T style={{ fontSize: S.xs, lineHeight: 16, color: C.onAccent, opacity: 0.8 }}>Danach: {home.after.title} ({home.after.label}, ca. {home.after.minutes} Min.)</T>
          ) : null}
        </View>
      ) : home && !home.next ? (
        <View style={card(C.surface)}>
          <T v="heading">Neue Schritte kommen bald</T>
          <T v="small">The next part of the book is being written on the laptop. Reviews keep going meanwhile.</T>
        </View>
      ) : null}

      {/* always there: with nothing due it's practice on his weakest points (his wish, 29 Dec) */}
      {home ? (
        <Tap onPress={() => onStart("review")} style={[card(C.surface), { flexDirection: "row", alignItems: "center", gap: 12 },
          home.recommend === "review" && { borderWidth: 1, borderColor: A.review.fg }]}>
          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: A.review.bg, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="refresh" size={22} color={A.review.fg} />
          </View>
          <View style={{ flex: 1 }}>
            {home.reviews.due > 0 ? (
              <>
                <T v="heading">Wiederholen{en(" · review") ? <T v="small" color={A.review.fg}> · review</T> : null}</T>
                <T v="small">{home.reviews.due} fällig · eine Runde ca. {home.reviews.minutes} Min.{home.recommend === "review" ? " · empfohlen" : ""}</T>
              </>
            ) : (
              <>
                <T v="heading">Üben{en(" · practice") ? <T v="small" color={A.review.fg}> · practice</T> : null}</T>
                <T v="small">Nichts fällig ✓ · deine schwächsten Punkte üben</T>
              </>
            )}
          </View>
          <Ionicons name="chevron-forward" size={20} color={A.review.fg} />
        </Tap>
      ) : null}

      {home?.syllabus ? (
        <Tap onPress={onMap} style={[card(C.surface), { gap: 10 }]}>
          <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
            <T v="heading">Dein Weg zu {home.syllabus.level}</T>
            <T style={{ fontFamily: F.bold, fontSize: S.lg, lineHeight: 27, color: A.map.fg }}>{home.syllabus.percent} %</T>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: "rgba(251,146,60,.2)" }}>
            <View style={{ height: 8, borderRadius: 4, width: `${Math.max(2, home.syllabus.percent)}%`, backgroundColor: A.map.fg }} />
          </View>
          <View style={{ flexDirection: "row", gap: 4 }}>
            {home.syllabus.lessons.map((l) => (
              <View key={l.lesson} style={{ flex: 1, alignItems: "center", gap: 2, opacity: l.state === "todo" ? 0.35 : 1 }}>
                <T style={{ fontSize: S.body, lineHeight: 22 }} importantForAccessibility="no">{l.emoji}</T>
                <T v="meta" color={l.state === "now" ? A.map.fg : l.state === "done" ? C.good : C.faint}>{l.lesson}</T>
              </View>
            ))}
          </View>
          {lesson ? <SectionPills sections={lesson.sections} /> : null}
          <T v="meta" color={C.faint}>Tippen für die ganze Karte</T>
        </Tap>
      ) : null}

      {home && home.mistakes.length ? (
        <View style={[card(C.surface), { gap: 10 }]}>
          <T v="heading">Deine letzten Fehler{en(" · your last mistakes") ? <T v="small" color={A.mistakes.fg}> · your last mistakes</T> : null}</T>
          {home.mistakes.map((m, i) => (
            <View key={i} style={{ gap: 2 }}>
              {m.given ? <T v="small" style={{ textDecorationLine: "line-through" }} color={A.mistakes.fg}>{m.given}</T> : null}
              <T style={{ fontFamily: F.semibold }}>{m.correct}</T>
            </View>
          ))}
          <T v="meta" color={C.faint}>They come back in your reviews until they stick.</T>
        </View>
      ) : null}

      {home && home.week.answers > 0 ? (
        <T v="meta" style={{ textAlign: "center" }}>
          Diese Woche: {home.week.days} {home.week.days === 1 ? "Tag" : "Tage"} geübt · {home.week.answers} Antworten
          {home.week.accuracy !== null ? ` · ${home.week.accuracy} % richtig` : ""}
        </T>
      ) : null}

      {/* housekeeping: only when it matters */}
      {pack && (offline || pack.mediaMissing) ? (
        <View style={{ alignItems: "center", gap: 2 }}>
          <T v="meta" style={{ textAlign: "center" }}>
            Offline-Paket: {pack.steps} {pack.steps === 1 ? "Schritt" : "Schritte"} + {pack.reviews} {pack.reviews === 1 ? "Wiederholung" : "Wiederholungen"}
            {" "}· aktualisiert {ago(pack.syncedAt)}{pack.mediaMissing ? ` · ${pack.mediaMissing} Audio/Bilder fehlen noch` : ""}
          </T>
          {en("x") ? <T v="meta" color={C.faint}>offline pack: for when the PC is off</T> : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

function Chip({ text, icon }: { text: string; icon?: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: R.pill, backgroundColor: "rgba(10,11,15,.12)" }}>
      {icon ? <Ionicons name={icon} size={13} color={C.onAccent} /> : null}
      <T style={{ fontFamily: F.semibold, fontSize: S.sm, lineHeight: 19, color: C.onAccent }}>{text}</T>
    </View>
  );
}

const card = (bg: string) => ({ padding: 16, borderRadius: R.lg, backgroundColor: bg });

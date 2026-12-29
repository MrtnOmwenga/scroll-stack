// Start: where the app opens (his feedback, 26 Dec: opening straight onto a card was jarring). One big card for the next
// step with what it asks of you (minutes, cards, step n of m), reviews that are due, a round to finish if one is half
// done, the way to A2, and the last mistakes. No streaks, no daily goal.
// When the PC doesn't answer, the same screen comes from the offline bundle (bundle.ts) with a banner saying so, and a
// status line at the bottom shows what the bundle still holds and how old it is.
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Button } from "../components/Button";
import { T } from "../components/T";
import { bundleStatus, homeData, onBundleChange, syncBundle } from "../lib/bundle";
import { savedRound } from "../lib/offline";
import type { Home, Mode } from "../lib/types";
import { A, C, F, R } from "../theme";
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
        <T v="display" style={{ fontSize: 32, lineHeight: 37 }}>{greeting()}, Martin!</T>
      </View>

      {offline && home ? (
        <View style={[card(C.surface), { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: C.line }]}>
          <Ionicons name="cloud-offline-outline" size={22} color={C.muted} />
          <View style={{ flex: 1 }}>
            <T v="small" color={C.text}>PC nicht erreichbar · du lernst mit dem Offline-Paket</T>
            <T v="meta" color={C.faint}>PC unreachable · learning from the offline pack</T>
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
        <Pressable onPress={() => onStart("resume")} style={({ pressed }) => [card(C.raised), pressed && { opacity: 0.8 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Ionicons name="play-circle" size={34} color={C.accent} />
            <View style={{ flex: 1 }}>
              <T v="heading">Weitermachen <T v="small">· continue</T></T>
              <T v="small">{saved.round.title} · Karte {saved.idx + 1} von {saved.round.cards.length}</T>
            </View>
          </View>
        </Pressable>
      ) : null}

      {next ? (
        <View style={{ borderRadius: 22, backgroundColor: A.next.bg, padding: 18, gap: 10 }}>
          <T style={{ fontFamily: F.semibold, fontSize: 12, color: A.next.fg, opacity: 0.75 }}>Dein nächster Schritt · your next step</T>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <T style={{ fontSize: 22 }}>{lesson?.emoji ?? "📘"}</T>
            <T style={{ fontFamily: F.semibold, fontSize: 13, color: C.onAccent, flex: 1 }} numberOfLines={1}>
              Lektion {next.lesson} · {next.section} · {next.sectionTitle}
            </T>
          </View>
          <T style={{ fontFamily: F.bold, fontSize: 26, lineHeight: 30, color: C.onAccent }}>{next.title}</T>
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
          <T style={{ fontSize: 13, color: C.onAccent, opacity: 0.8 }}>
            Schritt {next.no} von {next.of}{home && home.sectionMinutes > next.minutes ? ` · noch ca. ${home.sectionMinutes} Min. für Teil ${next.section}` : ""}
          </T>
          <Pressable onPress={() => onStart("new")} style={({ pressed }) => [{ height: 52, borderRadius: 14, backgroundColor: C.onAccent,
            alignItems: "center", justifyContent: "center", marginTop: 4 }, pressed && { opacity: 0.85 }]}>
            <T style={{ fontFamily: F.bold, fontSize: 17, color: C.accent }}>Los geht&apos;s</T>
            <T style={{ fontSize: 11, lineHeight: 13, color: C.accent, opacity: 0.7 }}>let&apos;s go</T>
          </Pressable>
          {home?.after ? (
            <T style={{ fontSize: 12, color: C.onAccent, opacity: 0.7 }}>Danach: {home.after.title} ({home.after.label}, ca. {home.after.minutes} Min.)</T>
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
        <Pressable onPress={() => onStart("review")} style={({ pressed }) => [card(A.review.bg), { flexDirection: "row", alignItems: "center", gap: 12 },
          home.recommend === "review" && { borderWidth: 1, borderColor: A.review.fg }, pressed && { opacity: 0.8 }]}>
          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: A.review.fg, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="refresh" size={22} color={A.review.bg} />
          </View>
          <View style={{ flex: 1 }}>
            {home.reviews.due > 0 ? (
              <>
                <T v="heading">Wiederholen <T v="small" color={A.review.fg}>· review</T></T>
                <T v="small">{home.reviews.due} fällig (due) · eine Runde ca. {home.reviews.minutes} Min.{home.recommend === "review" ? " · empfohlen (recommended)" : ""}</T>
              </>
            ) : (
              <>
                <T v="heading">Üben <T v="small" color={A.review.fg}>· practice</T></T>
                <T v="small">Nichts fällig ✓ · keep practising your weakest points</T>
              </>
            )}
          </View>
          <Ionicons name="chevron-forward" size={20} color={A.review.fg} />
        </Pressable>
      ) : null}

      {home?.syllabus ? (
        <Pressable onPress={onMap} style={({ pressed }) => [card(A.map.bg), { gap: 10 }, pressed && { opacity: 0.85 }]}>
          <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
            <T v="heading">Dein Weg zu {home.syllabus.level} <T v="small" color={A.map.fg}>· your way to {home.syllabus.level}</T></T>
            <T style={{ fontFamily: F.bold, fontSize: 20, color: A.map.fg }}>{home.syllabus.percent} %</T>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: "rgba(251,146,60,.2)" }}>
            <View style={{ height: 8, borderRadius: 4, width: `${Math.max(2, home.syllabus.percent)}%`, backgroundColor: A.map.fg }} />
          </View>
          <View style={{ flexDirection: "row", gap: 4 }}>
            {home.syllabus.lessons.map((l) => (
              <View key={l.lesson} style={{ flex: 1, alignItems: "center", gap: 2, opacity: l.state === "todo" ? 0.35 : 1 }}>
                <T style={{ fontSize: 16 }}>{l.emoji}</T>
                <T v="meta" style={{ fontSize: 10 }} color={l.state === "now" ? A.map.fg : l.state === "done" ? C.good : C.faint}>{l.lesson}</T>
              </View>
            ))}
          </View>
          {lesson ? <SectionPills sections={lesson.sections} /> : null}
          <T v="meta" color={C.faint}>Tippen für die ganze Karte · tap for the full map</T>
        </Pressable>
      ) : null}

      {home && home.mistakes.length ? (
        <View style={[card(A.mistakes.bg), { gap: 10 }]}>
          <T v="heading">Deine letzten Fehler <T v="small" color={A.mistakes.fg}>· your last mistakes</T></T>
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
          Diese Woche (this week): {home.week.days} {home.week.days === 1 ? "Tag" : "Tage"} geübt · {home.week.answers} Antworten
          {home.week.accuracy !== null ? ` · ${home.week.accuracy} % richtig` : ""}
        </T>
      ) : null}

      {pack ? (
        <View style={{ alignItems: "center", gap: 2 }}>
          <T v="meta" style={{ textAlign: "center" }}>
            Offline-Paket: {pack.steps} {pack.steps === 1 ? "Schritt" : "Schritte"} + {pack.reviews} {pack.reviews === 1 ? "Wiederholung" : "Wiederholungen"}
            {" "}· aktualisiert {ago(pack.syncedAt)}{pack.mediaMissing ? ` · ${pack.mediaMissing} Audio/Bilder fehlen noch` : ""}
          </T>
          <T v="meta" color={C.faint} style={{ fontSize: 10 }}>offline pack: for when the PC is off</T>
        </View>
      ) : null}
    </ScrollView>
  );
}

function Chip({ text, icon }: { text: string; icon?: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: R.pill, backgroundColor: "rgba(10,11,15,.12)" }}>
      {icon ? <Ionicons name={icon} size={13} color={C.onAccent} /> : null}
      <T style={{ fontFamily: F.semibold, fontSize: 13, color: C.onAccent }}>{text}</T>
    </View>
  );
}

const card = (bg: string) => ({ padding: 16, borderRadius: R.lg, backgroundColor: bg });

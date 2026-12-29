// Karte: the way to A2 as a route map (lessons, sections, percent), how each grammar point is doing, and the settings.
import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, Switch, View } from "react-native";
import { T } from "../components/T";
import { Tap } from "../components/Tap";
import { api } from "../lib/api";
import { getPref, setPref } from "../lib/prefs";
import type { MapData, Settings } from "../lib/types";
import { A, C, F, R, S } from "../theme";
import { RouteMap } from "./RouteMap";

// concept ids → readable names (L10.komparativ → "Komparativ"); unknown ones show the id's last part
const NAMES: Record<string, string> = {
  "L6.sie-formal": "Sie (formal)", "L8.perfekt-sein": "Perfekt mit sein", "A1.nicht-kein": "nicht / kein",
  "L9.perfekt-praefix": "Partizip: an-, auf-, über-, er-", "L8.seit-vor": "seit / vor", "L9.dass": "dass-Sätze",
  "L9.ob": "ob-Sätze", "L5.dativ-fem": "Dativ: dem / der / den …n", "L8.dativ-person": "mir / dir: geben, zeigen, gefallen",
  "L10.a1b-text": "Text: Schönheit", "L10.komparativ": "Komparativ: -er", "L10.komparativ-umlaut": "Komparativ: Umlaut & besondere",
  "L10.als-wie": "als / so … wie", "L10.kleidung": "Kleidung",
};
const nameOf = (c: string) => NAMES[c] ?? c.split(".").pop()!;

function status(c: MapData["concepts"][number]) {
  if (c.openMistakes > 0) return { label: "üben · practise", color: C.bad };
  if (new Date(c.dueAt).getTime() <= Date.now()) return { label: "fällig · due", color: C.accent };
  if (c.step >= 3) return { label: "sitzt · solid", color: C.good };
  return { label: "lernen · learning", color: C.muted };
}

export function KarteScreen({ active }: { active: boolean }) {
  const [map, setMap] = useState<MapData | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [width, setWidth] = useState(0);
  const [sounds, setSounds] = useState(getPref("sounds"));
  const [haptics, setHaptics] = useState(getPref("haptics"));
  const [english, setEnglish] = useState(getPref("english"));
  const [saveError, setSaveError] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([api.map(), api.settings()])
      .then(([m, s]) => { setMap(m); setSettings(s); setError(false); })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { if (active) load(); }, [active, load]);

  // a failed save is shown (it used to be swallowed: the switch looked changed but wasn't)
  const save = (s: Partial<Settings>) => api.saveSettings(s).then((x) => { setSettings(x); setSaveError(false); }).catch(() => setSaveError(true));

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 22 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.accent} />}>
      <View><T v="display">Karte</T><T v="small">Map, grammar and settings</T></View>
      {error ? <T v="small" color={C.bad}>No connection to the PC.</T> : null}

      {map?.syllabus ? (
        <View style={{ gap: 14 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          <View style={{ padding: 16, borderRadius: R.lg, backgroundColor: A.map.bg, gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
              <T v="heading">Auf dem Weg zu {map.syllabus.level} <T v="small" color={A.map.fg}>· on the way to {map.syllabus.level}</T></T>
              <T style={{ fontFamily: F.bold, fontSize: S.xl, lineHeight: 40, color: A.map.fg }}>{map.syllabus.percent} %</T>
            </View>
            <View style={{ height: 10, borderRadius: 5, backgroundColor: "rgba(251,146,60,.2)" }}>
              <View style={{ height: 10, borderRadius: 5, width: `${Math.max(2, map.syllabus.percent)}%`, backgroundColor: A.map.fg }} />
            </View>
            <T v="small">{map.syllabus.sectionsDone} von {map.syllabus.sections} Teilen geschafft (A, B, C und Test in jeder Lektion)</T>
          </View>
          {width ? <RouteMap syllabus={map.syllabus} width={width} /> : null}
          <T v="meta" color={C.faint} style={{ textAlign: "center" }}>Danach: B1 🚀</T>
        </View>
      ) : null}

      {map && map.concepts.some((c) => /^[WQ]\./.test(c.concept)) ? (
        <View style={{ padding: 14, borderRadius: R.lg, backgroundColor: A.word.bg, gap: 4 }}>
          <T v="heading" color={A.word.fg}>Aus deinen Fragen · from your questions</T>
          <T v="small">{map.concepts.filter((c) => /^W\./.test(c.concept)).length} words you looked up and {map.concepts.filter((c) => /^Q\./.test(c.concept)).length} topics
            you asked about are in your reviews.</T>
        </View>
      ) : null}

      {map && map.concepts.length ? (
        <View style={{ gap: 8 }}>
          <T v="label">Grammatik</T>
          {map.concepts.filter((c) => !/^[WQ]\./.test(c.concept)).map((c) => {
            const s = status(c);
            return (
              <View key={c.concept} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: s.color }} />
                <T style={{ flex: 1 }}>{nameOf(c.concept)}</T>
                <T v="meta" color={s.color}>{s.label}</T>
              </View>
            );
          })}
        </View>
      ) : null}

      {settings ? (
        <View style={{ gap: 14 }}>
          <T v="label">Einstellungen</T>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <T>Nur Wiederholung</T>
              <T v="small">No new material until you switch this off.</T>
            </View>
            <Switch value={settings.reviewOnly} onValueChange={(v) => save({ reviewOnly: v })}
              trackColor={{ true: C.accent, false: C.edge }} thumbColor={C.text} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <T>Töne</T>
              <T v="small">A little sound for right, wrong and done.</T>
            </View>
            <Switch value={sounds} onValueChange={(v) => { setSounds(v); setPref("sounds", v); }}
              trackColor={{ true: C.accent, false: C.edge }} thumbColor={C.text} />
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <T>Vibration</T>
              <T v="small">A short buzz for right, wrong and taps.</T>
            </View>
            <Switch value={haptics} onValueChange={(v) => { setHaptics(v); setPref("haptics", v); }}
              trackColor={{ true: C.accent, false: C.edge }} thumbColor={C.text} />
          </View>
          <View style={{ gap: 8 }}>
            <T>Englische Hinweise</T>
            <T v="small">The small English under German labels. Auto: shown for your first 3 weeks, then German only.</T>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {(["auto", "on", "off"] as const).map((v) => (
                <Tap key={v} onPress={() => { setEnglish(v); setPref("english", v); }}
                  style={{ flex: 1, minHeight: 44, borderRadius: R.md, alignItems: "center", justifyContent: "center", backgroundColor: english === v ? C.accent : C.raised }}>
                  <T color={english === v ? C.onAccent : C.text}>{v === "auto" ? "Auto" : v === "on" ? "Immer" : "Nie"}</T>
                </Tap>
              ))}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            <T>New material: about {Math.round(settings.newShare * 100)}% of cards</T>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {[0.2, 0.35, 0.5].map((v) => (
                <Tap key={v} onPress={() => save({ newShare: v })}
                  style={{ flex: 1, minHeight: 44, borderRadius: R.md, alignItems: "center", justifyContent: "center",
                    backgroundColor: Math.abs(settings.newShare - v) < 0.01 ? C.accent : C.raised }}>
                  <T color={Math.abs(settings.newShare - v) < 0.01 ? C.onAccent : C.text}>{v === 0.2 ? "Weniger" : v === 0.35 ? "Normal" : "Mehr"}</T>
                </Tap>
              ))}
            </View>
          </View>
          {saveError ? <T v="small" color={C.bad}>Couldn&apos;t save that: the PC isn&apos;t reachable. Try again when it&apos;s back.</T> : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

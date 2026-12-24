// Karte: where you are in the course (rounds done per unit), how each grammar point is doing, and the two settings.
import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Switch, View } from "react-native";
import { T } from "../components/T";
import { api } from "../lib/api";
import type { MapData, Settings } from "../lib/types";
import { C, R } from "../theme";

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
  if (c.openMistakes > 0) return { label: "üben", color: C.bad };
  if (new Date(c.dueAt).getTime() <= Date.now()) return { label: "fällig", color: C.accent };
  if (c.step >= 3) return { label: "sitzt", color: C.good };
  return { label: "lernen", color: C.muted };
}

export function KarteScreen({ active }: { active: boolean }) {
  const [map, setMap] = useState<MapData | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([api.map(), api.settings()])
      .then(([m, s]) => { setMap(m); setSettings(s); setError(false); })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { if (active) load(); }, [active, load]);

  const save = (s: Partial<Settings>) => api.saveSettings(s).then(setSettings).catch(() => {});

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 22 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.accent} />}>
      <T v="display">Karte</T>
      {error ? <T v="small" color={C.bad}>No connection to the PC.</T> : null}

      {map ? (
        <View style={{ gap: 10 }}>
          <T v="label">Kurs</T>
          {map.units.map((u) => (
            <View key={u.unit} style={{ padding: 14, borderRadius: R.md, backgroundColor: C.surface, gap: 8 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <T v="heading" style={{ flex: 1 }}>{u.title}</T>
                <T v="meta">{u.done}/{u.rounds}</T>
              </View>
              <View style={{ height: 4, borderRadius: 2, backgroundColor: C.line }}>
                <View style={{ height: 4, borderRadius: 2, width: `${(u.done / Math.max(1, u.rounds)) * 100}%`, backgroundColor: u.done === u.rounds ? C.good : C.accent }} />
              </View>
              <T v="meta" color={C.faint}>Lektion {u.lesson}</T>
            </View>
          ))}
        </View>
      ) : null}

      {map && map.concepts.length ? (
        <View style={{ gap: 8 }}>
          <T v="label">Grammatik</T>
          {map.concepts.map((c) => {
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
              trackColor={{ true: C.accent, false: C.line }} thumbColor={C.text} />
          </View>
          <View style={{ gap: 8 }}>
            <T>New material: about {Math.round(settings.newShare * 100)}% of cards</T>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {[0.2, 0.35, 0.5].map((v) => (
                <Pressable key={v} onPress={() => save({ newShare: v })}
                  style={{ flex: 1, paddingVertical: 10, borderRadius: R.md, alignItems: "center",
                    backgroundColor: Math.abs(settings.newShare - v) < 0.01 ? C.accent : C.raised }}>
                  <T color={Math.abs(settings.newShare - v) < 0.01 ? C.onAccent : C.text}>{v === 0.2 ? "Weniger" : v === 0.35 ? "Normal" : "Mehr"}</T>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

import { useEffect, useState } from "react";
import { Pressable, SectionList, StyleSheet, View } from "react-native";
import { Avatar } from "../components/Avatar";
import { EmptyState } from "../components/EmptyState";
import { ScreenHeader } from "../components/ScreenHeader";
import { T } from "../components/T";
import { api } from "../lib/api";
import type { CreatorSummary } from "../lib/types";
import { C } from "../theme";
import { RoomAvatar } from "./ChatScreen";

const SECTIONS: { role: CreatorSummary["role"]; title: string }[] = [
  { role: "creator", title: "Creators" },
  { role: "reviewer", title: "Reviewers" },
  { role: "bites", title: "Bites" },
];

export function CreatorsScreen({ top, onOpen, onOpenRoom }: { top: number; onOpen: (id: string) => void; onOpenRoom: () => void }) {
  const [items, setItems] = useState<CreatorSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api.personas().then(setItems).catch(() => setFailed(true));
  }, []);

  return (
    <View style={[styles.screen, { paddingTop: top }]}>
      <ScreenHeader title="Creators" />
      {!items ? (
        <EmptyState loading={!failed} title={failed ? "Can't reach your PC" : ""} />
      ) : (
        <SectionList
          sections={SECTIONS.map((s) => ({ title: s.title, data: items.filter((p) => p.role === s.role) })).filter((s) => s.data.length)}
          keyExtractor={(p) => p.id}
          stickySectionHeadersEnabled={false}
          ListHeaderComponent={
            <Pressable style={[styles.row, { paddingTop: 16 }]} onPress={onOpenRoom}>
              <RoomAvatar size={52} />
              <View style={{ flex: 1 }}>
                <T v="heading">Ask anyone</T>
                <T v="small" numberOfLines={2}>Not sure who to ask? The creator who knows the topic answers.</T>
              </View>
            </Pressable>
          }
          renderSectionHeader={({ section }) => <T v="label" style={styles.section}>{section.title}</T>}
          renderItem={({ item: p }) => (
            <Pressable style={styles.row} onPress={() => onOpen(p.id)}>
              <Avatar name={p.name} color={p.color} url={p.avatar_url} size={52} />
              <View style={{ flex: 1 }}>
                <T v="heading">{p.name} <T v="meta">{p.handle}</T></T>
                <T v="small" numberOfLines={2}>{p.tagline}</T>
              </View>
              <T v="meta">{p.videos}</T>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.ink },
  section: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
});

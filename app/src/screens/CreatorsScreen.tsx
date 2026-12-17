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
import Constants from "expo-constants";
import * as Updates from "expo-updates";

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
          ListFooterComponent={<VersionLine />}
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

/** Which app, update and server you're on: "1.1.0 (build 4) · update 17 Dec 14:02 · server 3b6fdf2". */
function VersionLine() {
  const [server, setServer] = useState<string | null>(null);
  useEffect(() => {
    api.serverVersion().then((v) => setServer(v.commit)).catch(() => setServer(null));
  }, []);
  const app = Constants.expoConfig?.version ?? "?";
  const build = Constants.expoConfig?.android?.versionCode;
  const when = (d: Date) => d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const update = Updates.isEmbeddedLaunch || !Updates.createdAt ? "no update yet" : `update ${when(Updates.createdAt)}`;
  return (
    <T v="meta" style={styles.version} selectable>
      Scroll Stack {app}{build ? ` (build ${build})` : ""} · {update}{server ? ` · server ${server}` : ""}
    </T>
  );
}

const styles = StyleSheet.create({
  version: { textAlign: "center", paddingTop: 24, paddingBottom: 30, color: C.faint },
  screen: { flex: 1, backgroundColor: C.ink },
  section: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
});

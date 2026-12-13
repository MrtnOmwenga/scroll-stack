import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, StyleSheet, View, useWindowDimensions } from "react-native";
import { T } from "../components/T";
import { VideoCard } from "./VideoCard";
import { QuizCard } from "./QuizCard";
import type { FeedItem, VideoItem } from "../lib/types";
import { prefetch } from "../lib/offline";
import { C } from "../theme";

type ViewToken = { index?: number | null; isViewable: boolean };

type Props = {
  items: FeedItem[];
  startIndex?: number;
  topInset: number;
  /** page height; defaults to the window (the home feed passes window minus the nav bar) */
  pageHeight?: number;
  bottomInset: number;
  visible: boolean;
  onOpenComments: (v: VideoItem) => void;
  onOpenPersona: (id: string, fromVideo?: number) => void;
  onChange: (v: VideoItem) => void;
  onNearEnd?: () => void;
  empty?: React.ReactNode;
  /** shown as one last page after the final item (the main feed's "you're caught up") */
  footer?: React.ReactNode;
};

export function Feed({ items, startIndex = 0, topInset, pageHeight, bottomInset, footer, visible, onOpenComments, onOpenPersona, onChange, onNearEnd, empty }: Props) {
  const win = useWindowDimensions();
  const height = pageHeight ?? win.height;
  const [active, setActive] = useState(startIndex);
  const onViewable = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const first = viewableItems.find((v) => v.isViewable);
    if (first?.index != null) setActive(first.index);
  }).current;

  // keep the next few videos downloaded
  useEffect(() => {
    if (items.length) prefetch(items, active);
  }, [active, items]);

  const render = useCallback(
    ({ item, index }: { item: FeedItem; index: number }) =>
      item.kind === "quiz" ? (
        <QuizCard item={item} height={height} />
      ) : (
        <VideoCard
          item={item}
          active={visible && index === active}
          height={height}
          topInset={topInset}
          bottomInset={bottomInset}
          onOpenComments={onOpenComments}
          onOpenPersona={onOpenPersona}
          onChange={onChange}
        />
      ),
    [active, visible, height, topInset, bottomInset, onOpenComments, onOpenPersona, onChange],
  );

  if (!items.length) return <View style={[styles.empty, { height }]}>{empty ?? <T style={styles.emptyText}>Nothing here yet.</T>}</View>;

  return (
    <FlatList
      data={items}
      keyExtractor={(it) => `${it.kind}-${it.id}`}
      renderItem={render}
      pagingEnabled
      decelerationRate="fast"
      snapToInterval={height}
      showsVerticalScrollIndicator={false}
      initialScrollIndex={startIndex}
      getItemLayout={(_, i) => ({ length: height, offset: height * i, index: i })}
      onViewableItemsChanged={onViewable}
      viewabilityConfig={{ itemVisiblePercentThreshold: 80 }}
      windowSize={3}
      initialNumToRender={2}
      maxToRenderPerBatch={2}
      removeClippedSubviews
      onEndReached={onNearEnd}
      onEndReachedThreshold={2}
      ListFooterComponent={footer ? <View style={[styles.empty, { height }]}>{footer}</View> : undefined}
    />
  );
}

const styles = StyleSheet.create({
  empty: { backgroundColor: C.ink, alignItems: "center", justifyContent: "center", padding: 30 },
  emptyText: { color: C.muted, textAlign: "center", lineHeight: 22 },
});

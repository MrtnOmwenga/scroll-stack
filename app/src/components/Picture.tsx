import { useState } from "react";
import { Image, Modal, Pressable, StyleSheet } from "react-native";
import { mediaUrl } from "../lib/api";
import { C, R } from "../theme";

// a picture served from the PC (a creator's drawing, or a photo I sent), or a local file while it's still sending
const uriOf = (u: string) => (u.startsWith("/media/") ? mediaUrl(u) : u);

/** An image in a comment or message. Tap to see it full screen; tap again or go back to close. */
export function Picture({ uri, width = 220, ratio = 1, gap = false }: { uri: string; width?: number; ratio?: number; gap?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="imagebutton" accessibilityLabel="Open picture">
        <Image source={{ uri: uriOf(uri) }} style={[styles.thumb, { width, height: width / ratio }, gap && { marginVertical: 6 }]} resizeMode="cover" />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.viewer} onPress={() => setOpen(false)}>
          <Image source={{ uri: uriOf(uri) }} style={StyleSheet.absoluteFill} resizeMode="contain" />
        </Pressable>
      </Modal>
    </>
  );
}

/** Drawings are 4:5 (studio/src/Still.tsx); photos show square. */
export const isDrawing = (uri: string) => uri.includes("/uploads/draw-");

const styles = StyleSheet.create({
  thumb: { borderRadius: R.md, backgroundColor: C.line },
  viewer: { flex: 1, backgroundColor: "black" },
});

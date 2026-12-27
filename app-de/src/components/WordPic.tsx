// The small picture of a concrete word: an emoji (drawn by the phone, so it works offline) or a cut-out from the book.
import { Image, Text, View } from "react-native";
import { mediaUrl } from "../lib/api";
import { C, R } from "../theme";

export function WordPic({ pic, size = 44, label }: { pic: string; size?: number; label?: string }) {
  const isImg = pic.startsWith("img/") || pic.startsWith("http");
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label ?? "Bild"}
      style={{ width: size, height: size, borderRadius: R.sm, backgroundColor: isImg ? "#FFFFFF" : C.raised,
        alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
      {isImg
        ? <Image source={{ uri: mediaUrl(pic) }} style={{ width: size - 6, height: size - 6 }} resizeMode="contain" />
        : <Text style={{ fontSize: size * 0.62, lineHeight: size * 0.8 }}>{pic}</Text>}
    </View>
  );
}

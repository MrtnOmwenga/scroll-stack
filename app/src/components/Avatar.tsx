import { useState } from "react";
import { Image, View } from "react-native";
import { mediaUrl } from "../lib/api";
import { C, F } from "../theme";
import { T } from "./T";

type Props = { name: string; color: string; url?: string | null; size?: number; ring?: boolean };

/** A creator's profile picture (generated, served from the PC), falling back to their initial on their colour. */
export function Avatar({ name, color, url, size = 44, ring = false }: Props) {
  const [failed, setFailed] = useState(false);
  const r = size / 2;
  return (
    <View
      style={{
        width: size, height: size, borderRadius: r, backgroundColor: color, overflow: "hidden",
        alignItems: "center", justifyContent: "center",
        borderWidth: ring ? Math.max(1.5, size / 30) : 0, borderColor: ring ? C.text : "transparent",
      }}
    >
      {url && !failed ? (
        <Image source={{ uri: mediaUrl(url) }} style={{ width: size, height: size }} onError={() => setFailed(true)} />
      ) : (
        <T style={{ fontFamily: F.bold, fontSize: size * 0.44, lineHeight: size * 0.56, color: C.ink }}>{name[0]}</T>
      )}
    </View>
  );
}

import type { ReactNode } from "react";
import { View } from "react-native";
import { Button } from "./Button";
import { Loader, Logo } from "./Loader";
import { T } from "./T";

type Props = { title: string; text?: string; loading?: boolean; action?: { label: string; onPress: () => void }; children?: ReactNode };

/** Centered message for loading, empty, offline and "caught up" states. */
export function EmptyState({ title, text, loading, action, children }: Props) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 14 }}>
      {loading ? <Loader /> : <Logo size={30} />}
      <T v="title" style={{ textAlign: "center" }}>{title}</T>
      {text ? <T v="small" style={{ textAlign: "center", maxWidth: 300 }}>{text}</T> : null}
      {children}
      {action ? <Button label={action.label} onPress={action.onPress} style={{ marginTop: 6 }} /> : null}
    </View>
  );
}

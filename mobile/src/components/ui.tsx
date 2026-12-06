import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from "react-native";

export const C = { navy: "#0B1F46", gold: "#E5AA24", green: "#059669", greenSoft: "#ecfdf5", red: "#dc2626", amber: "#b45309", ink: "#0B1F46", muted: "#64748b", line: "#e2e8f0", bg: "#F5F7FB", white: "#FFFFFF" };

export function Screen({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[{ flex: 1, backgroundColor: C.bg }, style]}>{children}</View>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function H({ children }: { children: React.ReactNode }) { return <Text style={s.h}>{children}</Text>; }
export function P({ children, muted, style }: { children: React.ReactNode; muted?: boolean; style?: object }) {
  return <Text style={[{ color: muted ? C.muted : C.ink, fontSize: 14, lineHeight: 20 }, style]}>{children}</Text>;
}

export function Btn({ title, onPress, variant = "primary", disabled, loading, style }: {
  title: string; onPress: () => void; variant?: "primary" | "outline" | "danger" | "dark"; disabled?: boolean; loading?: boolean; style?: ViewStyle;
}) {
  const bg = variant === "primary" ? C.navy : variant === "danger" ? C.red : variant === "dark" ? C.ink : C.white;
  const fg = variant === "outline" ? C.ink : C.white;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || loading}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1, borderWidth: variant === "outline" ? 1 : 0 }, style]}>
      {loading ? <ActivityIndicator color={fg} /> : <Text style={{ color: fg, fontWeight: "700", fontSize: 15 }}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, ...props }: { label: string } & TextInputProps) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontWeight: "600", color: C.ink }}>{label}</Text>
      <TextInput placeholderTextColor={C.muted} style={s.input} {...props} />
    </View>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityState={{ selected: active }}
      style={[s.chip, active && { backgroundColor: C.navy, borderColor: C.navy }]}>
      <Text style={{ color: active ? C.white : C.ink, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

export function Banner({ tone = "info", children }: { tone?: "info" | "error" | "warn" | "ok"; children: React.ReactNode }) {
  const map = { info: ["#eff6ff", "#1e3a8a"], error: ["#fef2f2", "#991b1b"], warn: ["#fffbeb", "#92400e"], ok: [C.greenSoft, "#065f46"] } as const;
  return <View style={{ backgroundColor: map[tone][0], padding: 12, borderRadius: 12 }}><Text style={{ color: map[tone][1] }}>{children}</Text></View>;
}

export function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 4 }}><Text style={{ color: C.muted }}>{k}</Text><Text style={{ color: C.ink, flexShrink: 1, textAlign: "right" }}>{v}</Text></View>;
}

const s = StyleSheet.create({
  card: { backgroundColor: C.white, borderRadius: 18, padding: 16, gap: 10, borderWidth: 1, borderColor: C.line },
  h: { fontSize: 18, fontWeight: "800", color: C.ink },
  btn: { minHeight: 50, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, borderColor: C.line },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, backgroundColor: C.white, fontSize: 15, color: C.ink },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.white },
});

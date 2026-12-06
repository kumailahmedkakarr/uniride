import { Redirect, Tabs } from "expo-router";
import { Image, Text, View } from "react-native";
import { useAuth } from "@/lib/auth";
import { C } from "@/components/ui";

const icon = (glyph: string) => ({ color }: { color: import("react-native").ColorValue }) => <Text style={{ color, fontSize: 18 }}>{glyph}</Text>;

export default function TabsLayout() {
  const { session, loading } = useAuth();
  if (!loading && !session) return <Redirect href="/login" />;
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: C.navy,
        headerTintColor: C.navy,
        headerTitleStyle: { fontWeight: "800", color: C.navy },
        headerLeft: () => (
          <View style={{ marginLeft: 14, padding: 2, borderRadius: 8, backgroundColor: C.white, borderWidth: 1, borderColor: C.line }}>
            <Image source={require("../../../assets/icon.png")} resizeMode="contain" style={{ width: 24, height: 24, borderRadius: 6 }} />
          </View>
        ),
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Ride now", tabBarIcon: icon("⚡") }} />
      <Tabs.Screen name="bookings" options={{ title: "My rides", tabBarIcon: icon("🧾") }} />
      <Tabs.Screen name="drive" options={{ title: "Drive", tabBarIcon: icon("🏍") }} />
      <Tabs.Screen name="alerts" options={{ title: "Alerts", tabBarIcon: icon("🔔") }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: icon("👤") }} />
    </Tabs>
  );
}

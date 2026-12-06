import { ActivityIndicator, Image, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { useAuth } from "@/lib/auth";
import { C } from "@/components/ui";

export default function Index() {
  const { session, loading } = useAuth();
  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: C.navy, padding: 24, gap: 14 }}>
        <View style={{ padding: 8, borderRadius: 28, backgroundColor: C.white }}>
          <Image source={require("../../assets/icon.png")} resizeMode="contain" style={{ width: 96, height: 96, borderRadius: 20 }} />
        </View>
        <Text style={{ fontSize: 20, fontWeight: "800", color: C.white }}>University Ride Sharing</Text>
        <Text style={{ fontSize: 13, fontWeight: "700", color: C.gold }}>Share Your Route. Split Your Fuel.</Text>
        <ActivityIndicator color={C.gold} style={{ marginTop: 6 }} />
      </View>
    );
  }
  return <Redirect href={session ? "/(tabs)" : "/login"} />;
}

import { useState } from "react";
import { Image, KeyboardAvoidingView, Linking, Platform, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase, configured, errorText, WEB_URL } from "@/lib/supabase";
import { Banner, Btn, C, Card, Field, P } from "@/components/ui";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 16, flexGrow: 1, justifyContent: "center" }}>
          <View style={{ alignItems: "center", gap: 8 }}>
            <View style={{ padding: 6, borderRadius: 24, backgroundColor: C.white, borderWidth: 1, borderColor: C.line }}>
              <Image source={require("../../assets/icon.png")} resizeMode="contain" style={{ width: 84, height: 84, borderRadius: 18 }} />
            </View>
            <Text style={{ fontSize: 22, fontWeight: "800", color: C.navy }}>University Ride Sharing</Text>
            <Text style={{ fontSize: 13, fontWeight: "700", color: C.gold }}>Share Your Route. Split Your Fuel.</Text>
            <P muted style={{ textAlign: "center" }}>Verified students &amp; staff · BUITEMS Pilot</P>
          </View>
          {!configured && <Banner tone="error">App not configured: set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.</Banner>}
          <Card>
            <Field label="University email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
            <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
            {error && <Banner tone="error">{error}</Banner>}
            <Btn title="Sign in" loading={busy} disabled={!email || !password} onPress={async () => {
              setBusy(true); setError(null);
              const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
              setBusy(false);
              if (error) return setError(errorText(error));
              router.replace("/(tabs)");
            }} />
          </Card>
          {WEB_URL ? (
            <View style={{ gap: 8 }}>
              <P muted style={{ textAlign: "center" }}>New here? Registration needs CNIC and university ID verification, done securely on the web.</P>
              <Btn title="Create an account" variant="outline" onPress={() => Linking.openURL(`${WEB_URL}/register`)} />
              <Btn title="Forgot password" variant="outline" onPress={() => Linking.openURL(`${WEB_URL}/login`)} />
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

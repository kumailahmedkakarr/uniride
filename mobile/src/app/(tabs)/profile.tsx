import { Linking, ScrollView } from "react-native";
import { router } from "expo-router";
import { supabase, WEB_URL } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { humanize } from "@/lib/format";
import { Btn, Card, H, Row } from "@/components/ui";
import { SosButton } from "@/components/sos";

export default function Profile() {
  const { profile } = useAuth();
  const web = (path: string) => WEB_URL && Linking.openURL(`${WEB_URL}${path}`);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      <Card>
        <H>{profile?.full_name ?? "—"}</H>
        <Row k="Email" v={profile?.email} />
        <Row k="Category" v={humanize(profile?.user_category)} />
        <Row k="Identity" v={humanize(profile?.verification_status)} />
        <Row k="Driving licence" v={humanize(profile?.licence_status)} />
        <Row k="Ride provider" v={humanize(profile?.provider_status)} />
        <Row k="Rating" v={`★ ${Number(profile?.rating_avg ?? 0).toFixed(1)} (${profile?.rating_count ?? 0})`} />
      </Card>
      <SosButton />
      {WEB_URL ? (
        <Card>
          <H>More on the full dashboard</H>
          <Btn title="Identity verification" variant="outline" onPress={() => web("/onboarding/verify")} />
          <Btn title="Vehicles & licence" variant="outline" onPress={() => web("/rider/vehicles")} />
          <Btn title="Earnings, commission & wallet" variant="outline" onPress={() => web("/rider/commission")} />
          <Btn title="Emergency contacts" variant="outline" onPress={() => web("/passenger/emergency-contacts")} />
          <Btn title="Support & complaints" variant="outline" onPress={() => web("/passenger/support")} />
        </Card>
      ) : null}
      <Btn title="Sign out" variant="dark" onPress={async () => { await supabase.auth.signOut(); router.replace("/login"); }} />
    </ScrollView>
  );
}

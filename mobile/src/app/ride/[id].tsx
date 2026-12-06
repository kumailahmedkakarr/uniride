import { useCallback, useEffect, useState } from "react";
import { Alert, Linking, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { supabase, errorText, WEB_URL } from "@/lib/supabase";
import { dateTime, humanize, pkr } from "@/lib/format";
import { LiveMap } from "@/components/live-map";
import { SosButton } from "@/components/sos";
import { Banner, Btn, C, Card, Chip, H, P, Row } from "@/components/ui";

type Detail = {
  ride: { id: string; status: string; is_instant: boolean; origin_name: string; destination_name: string; pickup_point_name: string; departure_at: string; pickup_lat: number | null; pickup_lng: number | null; origin_lat: number; origin_lng: number; destination_lat: number; destination_lng: number; distance_km: number; estimated_duration_minutes?: number | null; route_geometry?: [number, number][] | null; cancel_reason: string | null };
  provider: { full_name: string; verified: boolean; rating_avg: number; rating_count: number; phone: string | null; user_category: string };
  vehicle: { category: string; make: string; model: string; color: string; plate: string };
  my_trip: { id: string; status: string; contribution_amount: number; payment_method: string; start_otp: string | null; end_otp: string | null; payment_status: string | null; rated: boolean } | null;
};

export default function RideScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [score, setScore] = useState(5);
  const [comment, setComment] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("get_ride_detail", { p_ride_id: id });
    if (error) setError(errorText(error)); else setD(data as Detail);
  }, [id]);
  useEffect(() => {
    load();
    const ch = supabase.channel(`ride-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "ride_passengers", filter: `ride_id=eq.${id}` }, load)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "rides", filter: `id=eq.${id}` }, load).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, load]);

  if (!d) return <View style={{ padding: 16 }}>{error ? <Banner tone="error">{error}</Banner> : <P muted>Loading…</P>}</View>;
  const { ride, provider, vehicle, my_trip: trip } = d;
  const active = ride.status === "in_progress" && trip && (trip.status === "confirmed" || trip.status === "picked_up");
  const pickup = { lat: ride.pickup_lat ?? ride.origin_lat, lng: ride.pickup_lng ?? ride.origin_lng, name: ride.pickup_point_name };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}>
      <H>{ride.origin_name} → {ride.destination_name}</H>
      <P muted>{dateTime(ride.departure_at)} · {humanize(ride.status)}</P>
      {ride.status === "cancelled" && <Banner tone="error">Cancelled{ride.cancel_reason ? `: ${ride.cancel_reason}` : ""}</Banner>}
      {active && trip?.status === "confirmed" && ride.is_instant && <Banner tone="ok">Your rider is on the way. Share your pickup code only when you meet.</Banner>}
      <LiveMap
        rideId={ride.id}
        pickup={pickup}
        dest={{ lat: ride.destination_lat, lng: ride.destination_lng, name: ride.destination_name }}
        live={Boolean(active)}
        routeGeometry={ride.route_geometry}
        distanceKm={ride.distance_km}
        estimatedDurationMin={ride.estimated_duration_minutes}
      />

      {active && trip && (
        <Card style={{ borderColor: C.green, borderWidth: 2 }}>
          <H>Your trip codes</H>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {[["Pickup code", trip.start_otp, trip.status !== "confirmed"], ["Drop-off code", trip.end_otp, false]].map(([label, code, used]) => (
              <View key={label as string} style={{ flex: 1, backgroundColor: used ? "#f1f5f9" : C.greenSoft, borderRadius: 14, padding: 12, alignItems: "center" }}>
                <Text style={{ color: C.muted, fontSize: 12, fontWeight: "700" }}>{label as string}</Text>
                <Text style={{ fontSize: 30, fontWeight: "800", letterSpacing: 6, color: used ? C.muted : C.ink }}>{used ? "✓" : (code as string) ?? "—"}</Text>
              </View>
            ))}
          </View>
          <P muted>Never share codes by message. The rider must ask you in person.</P>
        </Card>
      )}

      <Card>
        <H>{provider.full_name}</H>
        <P muted>{provider.verified ? `✓ Verified ${humanize(provider.user_category)}` : "Not verified"} · ★ {Number(provider.rating_avg).toFixed(1)} ({provider.rating_count})</P>
        <Row k="Vehicle" v={`${vehicle.make} ${vehicle.model} · ${vehicle.color}`} />
        <Row k="Plate" v={vehicle.plate} />
        {provider.phone && <Btn title={`Call ${provider.full_name.split(" ")[0]}`} variant="outline" onPress={() => Linking.openURL(`tel:${provider.phone}`)} />}
      </Card>

      {trip && (
        <Card>
          <Row k="Trip" v={humanize(trip.status)} />
          <Row k="Contribution" v={pkr(trip.contribution_amount)} />
          <Row k="Payment" v={`${humanize(trip.payment_method)} · ${trip.payment_status ? humanize(trip.payment_status) : "not yet paid"}`} />
          {trip.status === "completed" && trip.payment_method === "digital" && trip.payment_status !== "succeeded" && WEB_URL ? (
            <Btn title={`Pay ${pkr(trip.contribution_amount)} online`} onPress={() => Linking.openURL(`${WEB_URL}/passenger/rides/${ride.id}`)} />
          ) : null}
        </Card>
      )}

      {trip?.status === "completed" && !trip.rated && (
        <Card>
          <H>Rate your rider</H>
          <View style={{ flexDirection: "row", gap: 8 }}>{[1, 2, 3, 4, 5].map((n) => <Chip key={n} label={"★".repeat(n)} active={score === n} onPress={() => setScore(n)} />)}</View>
          <TextInput value={comment} onChangeText={setComment} placeholder="Comment (optional)" maxLength={500} style={{ borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12 }} />
          <Btn title="Submit rating" onPress={async () => {
            const { error } = await supabase.rpc("submit_rating", { p_trip_id: trip.id, p_score: score, p_comment: comment || null, p_safety_compliant: true });
            if (error) Alert.alert("Rating failed", errorText(error)); else load();
          }} />
        </Card>
      )}

      {active && trip?.status === "confirmed" && ride.is_instant && (
        <Btn title="Cancel ride" variant="outline" onPress={() => Alert.alert("Cancel this ride?", "Your rider will be notified.", [
          { text: "Keep ride", style: "cancel" },
          { text: "Cancel ride", style: "destructive", onPress: async () => {
            const { error } = await supabase.rpc("cancel_instant_trip", { p_ride_id: ride.id, p_reason: "Cancelled by passenger in app" });
            if (error) Alert.alert("Could not cancel", errorText(error)); else load();
          } },
        ])} />
      )}
      {active && <SosButton rideId={ride.id} />}
    </ScrollView>
  );
}

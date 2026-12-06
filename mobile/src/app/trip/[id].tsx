import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Linking, RefreshControl, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as Location from "expo-location";
import { supabase, errorText } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { humanize, pkr } from "@/lib/format";
import { LiveMap } from "@/components/live-map";
import { SosButton } from "@/components/sos";
import { Banner, Btn, C, Card, H, P } from "@/components/ui";

type Ride = { id: string; status: string; is_instant: boolean; origin_name: string; destination_name: string; pickup_point_name: string; origin_lat: number; origin_lng: number; pickup_lat: number | null; pickup_lng: number | null; destination_lat: number; destination_lng: number; distance_km: number | null; estimated_duration_minutes: number | null; route_geometry: [number, number][] | null };
type T = { request_id: string; status: string; trip_id: string | null; trip_status: string | null; trip_payment_status: string | null; passenger_name: string; passenger_phone: string | null; seats: number; pickup_name: string; dropoff_name: string; quoted_contribution: number; payment_method: string };

export default function TripControls() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const [ride, setRide] = useState<Ride | null>(null);
  const [trips, setTrips] = useState<T[]>([]);
  const [sharing, setSharing] = useState(true);
  const [gps, setGps] = useState<string | null>(null);
  const sub = useRef<Location.LocationSubscription | null>(null);

  const load = useCallback(async () => {
    const [{ data: r }, { data: t }] = await Promise.all([
      supabase.from("rides").select("id, status, is_instant, origin_name, destination_name, pickup_point_name, origin_lat, origin_lng, pickup_lat, pickup_lng, destination_lat, destination_lng, distance_km, estimated_duration_minutes, route_geometry").eq("id", id).maybeSingle(),
      supabase.rpc("get_ride_requests_for_provider", { p_ride_id: id }),
    ]);
    setRide(r as Ride);
    setTrips(((t ?? []) as T[]).filter((x) => x.trip_id && x.status === "accepted"));
  }, [id]);
  useEffect(() => {
    load();
    const ch = supabase.channel(`trip-${id}`).on("postgres_changes", { event: "*", schema: "public", table: "ride_passengers", filter: `ride_id=eq.${id}` }, load).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [id, load]);

  // Share the real GPS position with the passenger while the ride is in progress (max one point / 15 s).
  useEffect(() => {
    if (!sharing || ride?.status !== "in_progress" || !session) return;
    let last = 0;
    (async () => {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") { setGps("Location permission denied — passenger cannot track you."); setSharing(false); return; }
      sub.current = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 15000, distanceInterval: 20 }, async (p) => {
        if (Date.now() - last < 15000) return;
        last = Date.now();
        const { error } = await supabase.from("ride_locations").insert({
          ride_id: id, provider_id: session.user.id, recorded_by: session.user.id,
          lat: p.coords.latitude, lng: p.coords.longitude,
          accuracy_m: p.coords.accuracy, heading: p.coords.heading, speed_mps: p.coords.speed,
        });
        setGps(error ? `Not shared: ${errorText(error)}` : `Location shared at ${new Date().toLocaleTimeString()}`);
      });
    })();
    return () => { sub.current?.remove(); sub.current = null; };
  }, [sharing, ride?.status, id, session]);

  if (!ride) return <View style={{ padding: 16 }}><P muted>Loading…</P></View>;
  const open = trips.filter((t) => t.trip_status === "confirmed" || t.trip_status === "picked_up").length;
  const first = trips[0];
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}>
      <H>{ride.origin_name} → {ride.destination_name}</H>
      <P muted>{humanize(ride.status)} · pickup at {ride.pickup_point_name}</P>
      <LiveMap
        rideId={ride.id}
        live={ride.status === "in_progress"}
        pickup={{ lat: ride.pickup_lat ?? ride.origin_lat, lng: ride.pickup_lng ?? ride.origin_lng, name: ride.pickup_point_name }}
        dest={{ lat: ride.destination_lat, lng: ride.destination_lng, name: ride.destination_name }}
        routeGeometry={ride.route_geometry}
        distanceKm={ride.distance_km}
        estimatedDurationMin={ride.estimated_duration_minutes}
      />
      {ride.status === "in_progress" && (
        <Card>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ fontWeight: "700" }}>Share live location</Text>
            <Switch value={sharing} onValueChange={setSharing} trackColor={{ true: C.green }} />
          </View>
          {gps && <P muted>{gps}</P>}
          {first?.pickup_name && <Btn title="Navigate to pickup" variant="outline" onPress={() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${ride.pickup_lat ?? ride.origin_lat},${ride.pickup_lng ?? ride.origin_lng}`)} />}
        </Card>
      )}
      {trips.map((t) => <TripCard key={t.trip_id} t={t} rideId={ride.id} instant={ride.is_instant} inProgress={ride.status === "in_progress"} onDone={load} />)}
      {ride.status === "in_progress" && (open > 0 ? <Banner>Complete or mark no-show for every passenger before finishing.</Banner> :
        <Btn title="Finish ride" onPress={async () => {
          const { error } = await supabase.rpc("complete_ride", { p_ride_id: ride.id });
          if (error) Alert.alert("Could not finish", errorText(error)); else { setSharing(false); router.replace("/(tabs)/drive"); }
        }} />)}
      {ride.status === "in_progress" && <SosButton rideId={ride.id} />}
    </ScrollView>
  );
}

function TripCard({ t, rideId, instant, inProgress, onDone }: { t: T; rideId: string; instant: boolean; inProgress: boolean; onDone: () => void }) {
  const [otp, setOtp] = useState("");
  const [cash, setCash] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const isCash = t.payment_method === "cash";
  const stage = t.trip_status === "confirmed" ? "start" : t.trip_status === "picked_up" ? "end" : null;
  const submit = async () => {
    setBusy(true);
    const { data, error } = stage === "start"
      ? await supabase.rpc("verify_pickup", { p_trip_id: t.trip_id, p_otp: otp })
      : await supabase.rpc("complete_trip", { p_trip_id: t.trip_id, p_otp: otp, p_cash_collected: isCash && cash });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: errorText(error) });
    if (data === false) return setMsg({ ok: false, text: "Incorrect code. Ask the passenger to read it from their app." });
    setOtp(""); setMsg({ ok: true, text: stage === "start" ? "Passenger picked up" : "Trip completed" }); onDone();
  };
  return (
    <Card>
      <H>{t.passenger_name} · {t.seats} seat(s)</H>
      <P muted>{t.pickup_name} → {t.dropoff_name}</P>
      <P>{pkr(t.quoted_contribution)} · {humanize(t.payment_method)} · {humanize(t.trip_status)}</P>
      {t.passenger_phone && <Btn title="Call passenger" variant="outline" onPress={() => Linking.openURL(`tel:${t.passenger_phone}`)} />}
      {inProgress && stage && (
        <View style={{ gap: 10 }}>
          <Text style={{ fontWeight: "700" }}>{stage === "start" ? "Ask for the PICKUP code" : "Ask for the DROP-OFF code"}</Text>
          <TextInput value={otp} onChangeText={(v) => setOtp(v.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={6} placeholder="4-digit code"
            style={{ borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 12, fontSize: 22, letterSpacing: 8, textAlign: "center" }} />
          {stage === "end" && isCash && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><Switch value={cash} onValueChange={setCash} trackColor={{ true: C.green }} /><P>I received {pkr(t.quoted_contribution)} in cash</P></View>
          )}
          <Btn title={stage === "start" ? "Confirm pickup" : "Complete trip"} loading={busy} disabled={otp.length < 4 || (stage === "end" && isCash && !cash)} onPress={submit} />
          {stage === "start" && (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Btn style={{ flex: 1 }} title="No-show" variant="outline" onPress={async () => {
                const { error } = await supabase.rpc("mark_no_show", { p_trip_id: t.trip_id });
                if (error) Alert.alert("Not allowed yet", errorText(error)); else onDone();
              }} />
              {instant && <Btn style={{ flex: 1 }} title="Cancel trip" variant="outline" onPress={async () => {
                const { error } = await supabase.rpc("cancel_instant_trip", { p_ride_id: rideId, p_reason: "Cancelled by rider in app" });
                if (error) Alert.alert("Could not cancel", errorText(error)); else router.replace("/(tabs)/drive");
              }} />}
            </View>
          )}
        </View>
      )}
      {msg && <Banner tone={msg.ok ? "ok" : "error"}>{msg.text}</Banner>}
    </Card>
  );
}

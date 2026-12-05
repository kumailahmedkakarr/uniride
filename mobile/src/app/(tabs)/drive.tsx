import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import * as Location from "expo-location";
import { supabase, errorText } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { humanize, pkr } from "@/lib/format";
import { Banner, Btn, C, Card, Chip, P } from "@/components/ui";

type Vehicle = { id: string; make: string; model: string; plate_number: string };
type Req = { id: string; pickup_name: string; dropoff_name: string; seats: number; payment_method: string; distance_km: number; quoted_contribution: number; note: string | null; pickup_km: number; passenger_name: string; passenger_category: string; passenger_rating: number };

export default function Drive() {
  const { session, profile } = useAuth();
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [vehicleId, setVehicleId] = useState<string | null>(null);
  const [online, setOnline] = useState(false);
  const [activeRide, setActiveRide] = useState<string | null>(null);
  const [requests, setRequests] = useState<Req[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sub = useRef<Location.LocationSubscription | null>(null);
  const uid = session?.user.id;

  const refresh = useCallback(async () => {
    if (!uid) return;
    const [{ data: v }, { data: a }, { data: r }] = await Promise.all([
      supabase.from("vehicles").select("id, make, model, plate_number").eq("owner_id", uid).eq("status", "approved"),
      supabase.from("driver_availability").select("vehicle_id, is_online").eq("provider_id", uid).maybeSingle(),
      supabase.from("rides").select("id").eq("provider_id", uid).eq("status", "in_progress").limit(1).maybeSingle(),
    ]);
    setVehicles((v ?? []) as Vehicle[]);
    setVehicleId((cur) => cur ?? a?.vehicle_id ?? v?.[0]?.id ?? null);
    setOnline(Boolean(a?.is_online));
    setActiveRide(r?.id ?? null);
  }, [uid]);
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  const loadRequests = useCallback(async () => {
    const { data, error } = await supabase.rpc("get_nearby_instant_requests");
    if (!error) setRequests((data ?? []) as Req[]);
  }, []);

  // While online: stream real location (max every 20 s) and refresh requests.
  useEffect(() => {
    if (!online) { setRequests([]); return; }
    loadRequests();
    let last = 0;
    Location.watchPositionAsync({ accuracy: Location.Accuracy.High, distanceInterval: 30, timeInterval: 20000 }, async (pos) => {
      if (Date.now() - last < 20000) return;
      last = Date.now();
      const { error } = await supabase.rpc("update_driver_location", { p_lat: pos.coords.latitude, p_lng: pos.coords.longitude });
      if (error) { setOnline(false); setError(errorText(error)); }
    }).then((s) => { sub.current = s; });
    const ch = supabase.channel("driver-notifs").on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, loadRequests).subscribe();
    const poll = setInterval(loadRequests, 10000);
    return () => { sub.current?.remove(); supabase.removeChannel(ch); clearInterval(poll); };
  }, [online, loadRequests]);

  const toggle = async () => {
    setError(null); setBusy(true);
    try {
      if (online) { await supabase.rpc("set_driver_offline"); setOnline(false); return; }
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") { setError("Location permission is required to go online."); return; }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const { error } = await supabase.rpc("set_driver_online", { p_vehicle_id: vehicleId, p_lat: pos.coords.latitude, p_lng: pos.coords.longitude });
      if (error) setError(errorText(error)); else setOnline(true);
    } finally { setBusy(false); }
  };

  if (profile && profile.provider_status !== "active") {
    return <View style={{ padding: 16, gap: 12 }}><Banner tone="warn">To drive you need a verified identity, a verified driving licence and an approved vehicle (status: {humanize(profile.provider_status)}). Register your vehicle and licence on the web app.</Banner></View>;
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} refreshControl={<RefreshControl refreshing={false} onRefresh={() => { refresh(); if (online) loadRequests(); }} />}>
      {activeRide && <Btn title="Open active trip controls" variant="dark" onPress={() => router.push(`/trip/${activeRide}`)} />}
      <Card style={{ alignItems: "center" }}>
        <Pressable onPress={toggle} disabled={busy || !vehicleId} accessibilityRole="switch" accessibilityState={{ checked: online }}
          style={{ width: 150, height: 150, borderRadius: 75, alignItems: "center", justifyContent: "center", backgroundColor: online ? C.green : C.ink, borderWidth: online ? 8 : 0, borderColor: "#a7f3d0" }}>
          <Text style={{ color: "#fff", fontWeight: "800", fontSize: 20 }}>{busy ? "…" : online ? "ONLINE" : "GO ONLINE"}</Text>
        </Pressable>
        <P muted style={{ textAlign: "center" }}>{online ? "Receiving nearby requests. Keep the app open." : "You are offline."}</P>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
          {vehicles.map((v) => <Chip key={v.id} label={`${v.make} ${v.model} · ${v.plate_number}`} active={v.id === vehicleId} onPress={() => !online && setVehicleId(v.id)} />)}
        </View>
        {vehicles.length === 0 && <P muted>No approved vehicle yet.</P>}
      </Card>
      {error && <Banner tone="error">{error}</Banner>}
      {online && (requests.length === 0 ? <P muted style={{ textAlign: "center" }}>Waiting for requests…</P> : requests.map((r) => (
        <Card key={r.id}>
          <Text style={{ fontWeight: "700" }}>📍 {r.pickup_name} <Text style={{ color: C.muted, fontWeight: "400" }}>({r.pickup_km} km away)</Text></Text>
          <Text>🏁 {r.dropoff_name} · {r.distance_km} km</Text>
          <P muted>{r.passenger_name} · {humanize(r.passenger_category)} · ★ {Number(r.passenger_rating).toFixed(1)} · {r.seats} seat(s) · {humanize(r.payment_method)}</P>
          {r.note ? <P>“{r.note}”</P> : null}
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 20, fontWeight: "800", color: C.green }}>{pkr(r.quoted_contribution)}</Text>
            <Btn title="Accept" style={{ paddingHorizontal: 28 }} loading={busy} onPress={async () => {
              setBusy(true);
              const { data, error } = await supabase.rpc("accept_instant_request", { p_request_id: r.id });
              setBusy(false);
              if (error) { setError(errorText(error)); return loadRequests(); }
              router.push(`/trip/${data as string}`);
            }} />
          </View>
        </Card>
      )))}
    </ScrollView>
  );
}

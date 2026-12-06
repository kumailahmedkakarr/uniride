import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { supabase, errorText } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { pkr } from "@/lib/format";
import { fetchDrivingRoute, PASSENGER_DISTANCE_LIMIT_ERROR, type MobileRouteResult, type Place } from "@/lib/location";
import { PlacePicker } from "@/components/place-picker";
import { Banner, Btn, C, Card, Chip, Field, H, P, Row } from "@/components/ui";

type Quote = { distance_km: number; max_distance_km?: number; estimated_duration_minutes?: number; contribution: number; commission: number; commission_rate: number; total_fuel_cost: number; mileage_kmpl: number; petrol_price_pkr: number; drivers_nearby: number };
type Live = { id: string; status: string; expires_at: string; ride_id: string | null; pickup_name: string; dropoff_name: string; quoted_contribution: number };

export default function RideNow() {
  const { profile } = useAuth();
  const [pickup, setPickup] = useState<Place | null>(null);
  const [dest, setDest] = useState<Place | null>(null);
  const [seats, setSeats] = useState(1);
  const [cat, setCat] = useState<string | null>(null);
  const [method, setMethod] = useState<"cash" | "digital">("cash");
  const [note, setNote] = useState("");
  const [route, setRoute] = useState<MobileRouteResult | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());

  // Resume a request that is still searching.
  useFocusEffect(useCallback(() => {
    supabase.from("instant_requests").select("id, status, expires_at, ride_id, pickup_name, dropoff_name, quoted_contribution")
      .eq("status", "searching").gt("expires_at", new Date().toISOString()).maybeSingle()
      .then(({ data }) => { if (data) setLive(data as Live); });
  }, []));

  useEffect(() => {
    if (!pickup || !dest) { setQuote(null); setRoute(null); setError(null); return; }
    let cancelled = false;
    (async () => {
      const r = await fetchDrivingRoute([pickup, dest], "passenger");
      if (cancelled) return;
      setRoute(r);
      if (!r.withinLimit) {
        setQuote(null);
        setError(r.limitMessage ?? PASSENGER_DISTANCE_LIMIT_ERROR);
        return;
      }
      const { data, error } = await supabase.rpc("quote_instant_ride", {
        p_seats: seats,
        p_category: cat,
        olat: pickup.lat,
        olng: pickup.lng,
        dlat: dest.lat,
        dlng: dest.lng,
        p_distance_km: r.distanceKm,
      });
      if (cancelled) return;
      setError(error ? errorText(error) : null);
      setQuote(error ? null : (data as Quote));
    })();
    return () => { cancelled = true; };
  }, [pickup, dest, seats, cat]);

  // Realtime + poll while searching; jump to the ride when a rider accepts.
  useEffect(() => {
    if (!live) return;
    const check = async () => {
      const { data } = await supabase.from("instant_requests").select("id, status, expires_at, ride_id, pickup_name, dropoff_name, quoted_contribution").eq("id", live.id).maybeSingle();
      if (!data) return;
      if (data.status === "accepted" && data.ride_id) { setLive(null); router.push(`/ride/${data.ride_id}`); }
      else setLive(data as Live);
    };
    const ch = supabase.channel(`instant-${live.id}`).on("postgres_changes", { event: "UPDATE", schema: "public", table: "instant_requests", filter: `id=eq.${live.id}` }, check).subscribe();
    const poll = setInterval(check, 8000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { supabase.removeChannel(ch); clearInterval(poll); clearInterval(tick); };
  }, [live?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (live) {
    const left = Math.max(0, Math.round((new Date(live.expires_at).getTime() - now) / 1000));
    const over = live.status !== "searching" || left === 0;
    return (
      <View style={{ flex: 1, padding: 20, justifyContent: "center", gap: 16 }}>
        <Card style={{ alignItems: "center", paddingVertical: 32 }}>
          {!over && <ActivityIndicator size="large" color={C.green} />}
          <H>{over ? (live.status === "cancelled" ? "Request cancelled" : "No rider accepted in time") : "Finding a rider nearby…"}</H>
          <P muted style={{ textAlign: "center" }}>{live.pickup_name} → {live.dropoff_name}</P>
          <Text style={{ fontSize: 22, fontWeight: "800", color: C.green }}>{pkr(live.quoted_contribution)}</Text>
          {!over && <P>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</P>}
        </Card>
        {error && <Banner tone="error">{error}</Banner>}
        {over ? <Btn title="Try again" onPress={() => setLive(null)} /> : <Btn title="Cancel request" variant="outline" loading={busy} onPress={async () => {
          setBusy(true);
          const { error } = await supabase.rpc("cancel_instant_request", { p_request_id: live.id });
          setBusy(false);
          if (error) setError(errorText(error)); else setLive(null);
        }} />}
      </View>
    );
  }

  const verified = profile?.verification_status === "verified";
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
      {!verified && <Banner tone="warn">Only verified students and staff can request rides. Complete verification on the web app.</Banner>}
      <Banner>Quetta service area · Maximum ride distance: 30 KM</Banner>
      <PlacePicker label="Pickup" value={pickup} onChange={setPickup} allowCurrent />
      <PlacePicker label="Where to?" value={dest} onChange={setDest} />
      <Card>
        <P muted>Vehicle</P>
        <View style={{ flexDirection: "row", gap: 8 }}>{[[null, "Any"], ["bike", "Motorcycle"], ["car", "Car"]].map(([v, l]) => <Chip key={l} label={l as string} active={cat === v} onPress={() => setCat(v)} />)}</View>
        <P muted>Seats</P>
        <View style={{ flexDirection: "row", gap: 8 }}>{[1, 2, 3, 4].map((n) => <Chip key={n} label={String(n)} active={seats === n} onPress={() => setSeats(n)} />)}</View>
        <P muted>Payment</P>
        <View style={{ flexDirection: "row", gap: 8 }}><Chip label="Cash" active={method === "cash"} onPress={() => setMethod("cash")} /><Chip label="Online" active={method === "digital"} onPress={() => setMethod("digital")} /></View>
        <Field label="Note for the rider (optional)" value={note} onChangeText={setNote} maxLength={300} placeholder="e.g. at the main gate, blue jacket" />
      </Card>
      {quote && (
        <Card>
          <P muted>Your petrol share (never more than this)</P>
          <Text style={{ fontSize: 30, fontWeight: "800", color: C.green }}>{pkr(quote.contribution)}</Text>
          <Row k={`Distance (${route?.source === "mapbox" || route?.source === "osrm" ? "road route" : "estimated"})`} v={`${quote.distance_km} km`} />
          {(route?.durationMin ?? quote.estimated_duration_minutes) ? <Row k="Estimated travel time" v={`~${route?.durationMin ?? quote.estimated_duration_minutes} min`} /> : null}
          <Row k="Petrol" v={`${pkr(quote.petrol_price_pkr)}/L · ${quote.mileage_kmpl} km/L`} />
          <Row k={`Includes URS commission (${quote.commission_rate}%)`} v={pkr(quote.commission)} />
          <Text style={{ color: quote.drivers_nearby ? C.green : C.amber, fontWeight: "700" }}>{quote.drivers_nearby ? `${quote.drivers_nearby} rider(s) online nearby` : "No riders online nearby right now"}</Text>
        </Card>
      )}
      {error && <Banner tone="error">{error}</Banner>}
      <Btn title="Request ride" loading={busy} disabled={!verified || !quote || !pickup || !dest || route?.withinLimit === false} onPress={async () => {
        if (!pickup || !dest) return;
        setBusy(true); setError(null);
        const r = await fetchDrivingRoute([pickup, dest], "passenger");
        if (!r.withinLimit) {
          setBusy(false);
          return setError(r.limitMessage ?? PASSENGER_DISTANCE_LIMIT_ERROR);
        }
        const { data, error } = await supabase.rpc("request_instant_ride", {
          p_pickup_name: pickup.name, p_pickup_lat: pickup.lat, p_pickup_lng: pickup.lng,
          p_dropoff_name: dest.name, p_dropoff_lat: dest.lat, p_dropoff_lng: dest.lng,
          p_seats: seats, p_category: cat, p_payment_method: method,
          p_distance_km: r.distanceKm, p_distance_source: r.source, p_note: note || null,
        });
        setBusy(false);
        if (error) return setError(errorText(error));
        const { data: row } = await supabase.from("instant_requests").select("id, status, expires_at, ride_id, pickup_name, dropoff_name, quoted_contribution").eq("id", data as string).single();
        setLive(row as Live);
      }} />
      <P muted style={{ textAlign: "center" }}>This is petrol cost-sharing with verified university members, not a taxi fare.</P>
    </ScrollView>
  );
}

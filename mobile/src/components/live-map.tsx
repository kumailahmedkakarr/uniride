import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";
import { supabase } from "@/lib/supabase";
import { estimateLiveArrival, QUETTA_CENTER } from "@/lib/location";
import { C } from "./ui";

type Pt = { lat: number; lng: number; name: string };

/** Shows Quetta pickup, destination, driving route polyline, live rider GPS, remaining KM, and ETA. */
export function LiveMap({
  rideId,
  pickup,
  dest,
  live,
  routeGeometry,
  distanceKm,
  estimatedDurationMin,
}: {
  rideId: string;
  pickup: Pt;
  dest: Pt;
  live: boolean;
  routeGeometry?: [number, number][] | null;
  distanceKm?: number | null;
  estimatedDurationMin?: number | null;
}) {
  const [pos, setPos] = useState<{ lat: number; lng: number; at: string; speedMps?: number | null } | null>(null);

  useEffect(() => {
    if (!live) return;
    const load = async () => {
      const { data } = await supabase
        .from("ride_locations")
        .select("lat, lng, recorded_at, speed_mps")
        .eq("ride_id", rideId)
        .order("recorded_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (data) setPos({ lat: data.lat, lng: data.lng, at: data.recorded_at, speedMps: data.speed_mps });
    };
    load();
    const ch = supabase
      .channel(`loc-${rideId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ride_locations", filter: `ride_id=eq.${rideId}` }, load)
      .subscribe();
    const poll = setInterval(load, 15000);
    return () => {
      supabase.removeChannel(ch);
      clearInterval(poll);
    };
  }, [rideId, live]);

  const lats = [pickup.lat || QUETTA_CENTER.lat, dest.lat || QUETTA_CENTER.lat, ...(pos ? [pos.lat] : [])];
  const lngs = [pickup.lng || QUETTA_CENTER.lng, dest.lng || QUETTA_CENTER.lng, ...(pos ? [pos.lng] : [])];
  const region = {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    latitudeDelta: Math.max(0.025, (Math.max(...lats) - Math.min(...lats)) * 1.6),
    longitudeDelta: Math.max(0.025, (Math.max(...lngs) - Math.min(...lngs)) * 1.6),
  };

  const eta = pos && live ? estimateLiveArrival({ lat: pos.lat, lng: pos.lng }, dest, pos.speedMps) : null;
  const polyCoords =
    routeGeometry && routeGeometry.length > 1
      ? routeGeometry.map(([latitude, longitude]) => ({ latitude, longitude }))
      : [
          { latitude: pickup.lat, longitude: pickup.lng },
          { latitude: dest.lat, longitude: dest.lng },
        ];

  return (
    <View style={{ height: 270, borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: C.line }}>
      <MapView style={{ flex: 1 }} region={region}>
        <Polyline coordinates={polyCoords} strokeColor="#0B1F46" strokeWidth={4} lineDashPattern={routeGeometry?.length ? undefined : [6, 6]} />
        <Marker coordinate={{ latitude: pickup.lat, longitude: pickup.lng }} title={`Pickup: ${pickup.name}`} pinColor={C.green} />
        <Marker coordinate={{ latitude: dest.lat, longitude: dest.lng }} title={`Destination: ${dest.name}`} pinColor={C.red} />
        {pos && live && <Marker coordinate={{ latitude: pos.lat, longitude: pos.lng }} title="Ride Provider (Live GPS)" pinColor="#2563eb" />}
      </MapView>
      <View
        style={{
          position: "absolute",
          top: 8,
          right: 8,
          backgroundColor: "#0B1F46",
          paddingHorizontal: 8,
          paddingVertical: 4,
          borderRadius: 8,
        }}
      >
        <Text style={{ color: "#E5AA24", fontSize: 11, fontWeight: "700" }}>
          Max 30 KM{distanceKm != null ? ` · ${distanceKm} km` : ""}
        </Text>
      </View>
      <Text
        style={{
          position: "absolute",
          bottom: 8,
          left: 8,
          right: 8,
          backgroundColor: "#fff",
          paddingHorizontal: 10,
          paddingVertical: 5,
          borderRadius: 8,
          fontSize: 12,
        }}
      >
        {!live
          ? "Location sharing stopped when this ride ended."
          : pos
            ? `Live GPS updated ${new Date(pos.at).toLocaleTimeString()}${eta ? ` · ${eta.remainingKm} km left (~${eta.etaMinutes} min ETA)` : ""}`
            : estimatedDurationMin
              ? `Waiting for provider GPS · Est. ${estimatedDurationMin} min`
              : "Waiting for the rider's GPS…"}
      </Text>
    </View>
  );
}

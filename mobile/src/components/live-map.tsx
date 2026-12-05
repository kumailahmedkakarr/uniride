import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import MapView, { Marker } from "react-native-maps";
import { supabase } from "@/lib/supabase";
import { C } from "./ui";

type Pt = { lat: number; lng: number; name: string };

/** Shows pickup, destination and the rider's latest REAL GPS point (realtime). Nothing is shown until a point exists. */
export function LiveMap({ rideId, pickup, dest, live }: { rideId: string; pickup: Pt; dest: Pt; live: boolean }) {
  const [pos, setPos] = useState<{ lat: number; lng: number; at: string } | null>(null);
  useEffect(() => {
    if (!live) return;
    const load = async () => {
      const { data } = await supabase.from("ride_locations").select("lat, lng, recorded_at").eq("ride_id", rideId).order("recorded_at", { ascending: false }).limit(1).maybeSingle();
      if (data) setPos({ lat: data.lat, lng: data.lng, at: data.recorded_at });
    };
    load();
    const ch = supabase.channel(`loc-${rideId}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "ride_locations", filter: `ride_id=eq.${rideId}` }, load).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [rideId, live]);
  const lats = [pickup.lat, dest.lat, ...(pos ? [pos.lat] : [])], lngs = [pickup.lng, dest.lng, ...(pos ? [pos.lng] : [])];
  const region = {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2, longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    latitudeDelta: Math.max(0.02, (Math.max(...lats) - Math.min(...lats)) * 1.6), longitudeDelta: Math.max(0.02, (Math.max(...lngs) - Math.min(...lngs)) * 1.6),
  };
  return (
    <View style={{ height: 260, borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: C.line }}>
      <MapView style={{ flex: 1 }} region={region}>
        <Marker coordinate={{ latitude: pickup.lat, longitude: pickup.lng }} title={`Pickup: ${pickup.name}`} pinColor={C.green} />
        <Marker coordinate={{ latitude: dest.lat, longitude: dest.lng }} title={`Destination: ${dest.name}`} pinColor={C.red} />
        {pos && <Marker coordinate={{ latitude: pos.lat, longitude: pos.lng }} title="Rider (live)" pinColor="#2563eb" />}
      </MapView>
      {live && (
        <Text style={{ position: "absolute", bottom: 8, left: 8, backgroundColor: "#fff", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, fontSize: 12 }}>
          {pos ? `Rider location updated ${new Date(pos.at).toLocaleTimeString()}` : "Waiting for the rider's GPS…"}
        </Text>
      )}
    </View>
  );
}

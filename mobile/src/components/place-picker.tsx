import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import MapView, { Marker, type MapPressEvent } from "react-native-maps";
import * as Location from "expo-location";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "@/lib/supabase";
import { currentPlace, type Place } from "@/lib/location";
import { Btn, C, Field, P } from "./ui";

const QUETTA = { latitude: 30.1798, longitude: 66.975, latitudeDelta: 0.16, longitudeDelta: 0.16 };

/** Choose a place: current GPS location, a campus/admin preset, a saved place, or a pin dropped on the map. */
export function PlacePicker({ label, value, onChange, allowCurrent }: { label: string; value: Place | null; onChange: (p: Place) => void; allowCurrent?: boolean }) {
  const [open, setOpen] = useState(false);
  const [presets, setPresets] = useState<Place[]>([]);
  const [q, setQ] = useState("");
  const [pin, setPin] = useState<Place | null>(null);
  const [locating, setLocating] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    (async () => {
      const [{ data: campuses }, { data: places }, { data: saved }] = await Promise.all([
        supabase.from("campuses").select("university_name, name, lat, lng").eq("is_active", true),
        supabase.from("places").select("name, lat, lng").eq("is_active", true).order("name"),
        supabase.from("saved_locations").select("label, name, lat, lng").order("label"),
      ]);
      setPresets([
        ...(saved ?? []).map((s) => ({ name: `${s.label}: ${s.name}`, lat: s.lat, lng: s.lng })),
        ...(campuses ?? []).map((c) => ({ name: `${c.university_name} ${c.name}`, lat: c.lat, lng: c.lng })),
        ...(places ?? []),
      ]);
    })();
  }, [open]);

  const pick = (p: Place) => { onChange(p); setOpen(false); setPin(null); setQ(""); };
  const shown = presets.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={{ borderWidth: 1, borderColor: value ? C.green : C.line, backgroundColor: value ? C.greenSoft : C.white, borderRadius: 14, padding: 14 }}>
        <Text style={{ color: C.muted, fontSize: 12, fontWeight: "600" }}>{label}</Text>
        <Text style={{ color: C.ink, fontSize: 15, marginTop: 2 }} numberOfLines={2}>{value?.name ?? "Tap to choose"}</Text>
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 16 }}>
            <Text style={{ fontSize: 18, fontWeight: "800" }}>{label}</Text>
            <Pressable onPress={() => setOpen(false)}><Text style={{ color: C.green, fontWeight: "700" }}>Close</Text></Pressable>
          </View>
          <View style={{ height: 260 }}>
            <MapView style={{ flex: 1 }} initialRegion={QUETTA} showsUserLocation onPress={async (e: MapPressEvent) => {
              const { latitude: lat, longitude: lng } = e.nativeEvent.coordinate;
              let name = `Pinned location (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
              try { const [a] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }); const l = [a?.name, a?.street, a?.district].filter(Boolean).join(", "); if (l) name = l; } catch { /* keep */ }
              setPin({ name, lat, lng });
            }}>
              {pin && <Marker coordinate={{ latitude: pin.lat, longitude: pin.lng }} title={pin.name} pinColor={C.green} />}
            </MapView>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} keyboardShouldPersistTaps="handled">
            {pin ? <Btn title={`Use pin: ${pin.name}`} onPress={() => pick(pin)} /> : <P muted>Tap the map to drop a pin, or choose below.</P>}
            {allowCurrent && <Btn title="Use my current location" variant="dark" loading={locating} onPress={async () => {
              setLocating(true); setMsg(null);
              const p = await currentPlace().catch(() => null);
              setLocating(false);
              if (p) pick(p); else setMsg("Location permission is needed to use your current location.");
            }} />}
            {msg && <P style={{ color: C.red }}>{msg}</P>}
            <Field label="Search places" value={q} onChangeText={setQ} placeholder="Campus, hostel, area…" />
            {shown.map((p) => (
              <Pressable key={`${p.name}-${p.lat}`} onPress={() => pick(p)} style={{ padding: 12, backgroundColor: C.white, borderRadius: 12, borderWidth: 1, borderColor: C.line }}>
                <Text style={{ color: C.ink }}>{p.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

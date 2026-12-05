import "server-only";
import { supabaseServer } from "@/lib/supabase/server";
import { presetPlaces } from "./places";
import type { NamedPlace } from "@/lib/types";

/** Campus/admin presets plus the passenger's own saved places. */
export async function passengerPresets(userId: string): Promise<NamedPlace[]> {
  const supabase = await supabaseServer();
  const [{ presets }, { data: saved }] = await Promise.all([
    presetPlaces(),
    supabase.from("saved_locations").select("label, name, lat, lng").eq("profile_id", userId).order("label"),
  ]);
  return [...(saved ?? []).map((s) => ({ name: `${s.label}: ${s.name}`, lat: s.lat, lng: s.lng })), ...presets];
}

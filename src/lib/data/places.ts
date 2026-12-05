import "server-only";
import { supabaseServer } from "@/lib/supabase/server";
import type { NamedPlace } from "@/lib/types";

/** Campuses + admin-curated places, used as quick presets in location pickers. */
export async function presetPlaces(): Promise<{ presets: NamedPlace[]; campuses: { id: string; name: string; university_name: string; lat: number; lng: number }[] }> {
  const supabase = await supabaseServer();
  const [{ data: campuses }, { data: places }] = await Promise.all([
    supabase.from("campuses").select("id, name, university_name, lat, lng").eq("is_active", true).order("name"),
    supabase.from("places").select("name, lat, lng").eq("is_active", true).order("name"),
  ]);
  const presets: NamedPlace[] = [
    ...(campuses ?? []).map((c) => ({ name: `${c.university_name} ${c.name}`, lat: c.lat, lng: c.lng })),
    ...(places ?? []),
  ];
  return { presets, campuses: campuses ?? [] };
}

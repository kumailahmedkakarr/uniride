import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { presetPlaces } from "@/lib/data/places";
import { PageHeader } from "@/components/ui/misc";
import { SavedLocations } from "./saved-locations";

export const metadata = { title: "Saved locations" };

export default async function Locations() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [{ data }, { presets }] = await Promise.all([
    supabase.from("saved_locations").select("id, label, name, lat, lng").eq("profile_id", s.userId).order("label"),
    presetPlaces(),
  ]);
  return (
    <>
      <PageHeader title="Saved Locations" description="Home, hostel and other places you travel from often. They appear first when you search for rides." />
      <SavedLocations userId={s.userId} items={data ?? []} presets={presets} />
    </>
  );
}

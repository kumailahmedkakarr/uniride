import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { signAsUser } from "@/lib/storage-user";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { RideCard } from "@/components/ride/ride-card";
import { PassengerAnnouncementsFeed } from "@/components/ride/authenticated-announcements";
import { FilterBar } from "@/components/admin/filter-bar";
import type { SearchRide } from "@/lib/types";

export const metadata = { title: "Available rides" };

export default async function AvailableRides({ searchParams }: { searchParams: Promise<{ campus?: string; cat?: string }> }) {
  const s = await requireSession();
  const sp = await searchParams;
  const supabase = await supabaseServer();
  const { data: campuses } = await supabase.from("campuses").select("id, university_name, name").eq("is_active", true).order("name");
  const { data } = await supabase.rpc("search_rides", {
    p_campus_id: sp.campus && /^[0-9a-f-]{36}$/.test(sp.campus) ? sp.campus : null,
    p_category: sp.cat === "bike" || sp.cat === "car" ? sp.cat : null, p_limit: 100,
  });
  const rides = (data ?? []) as SearchRide[];
  const avatars = await signAsUser(supabase, "profile-photos", rides.map((r) => r.provider_avatar_path).filter(Boolean) as string[]);
  return (
    <>
      <PageHeader title="Available Rides" description="All upcoming rides and live 1-hour rider announcements with free seats." />
      <PassengerAnnouncementsFeed currentUserId={s.userId} />
      <FilterBar filters={[
        { name: "campus", label: "Campus", type: "select", options: (campuses ?? []).map((c) => [c.id, `${c.university_name} ${c.name}`] as [string, string]) },
        { name: "cat", label: "Vehicle", type: "select", options: [["bike", "Motorcycle"], ["car", "Car"]] },
      ]} values={sp} />
      {rides.length === 0 ? <EmptyState title="No scheduled rides right now" description="Check live rider announcements above, or set up a recurring commute." /> : (
        <div className="space-y-3">{rides.map((r) => <RideCard key={r.ride_id} r={r} avatar={avatars[r.provider_avatar_path ?? ""]} />)}</div>
      )}
    </>
  );
}

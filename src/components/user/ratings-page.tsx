import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime } from "@/lib/format";
import { PageHeader, EmptyState, StatCard } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RateTrip } from "./rate-trip";

/** as = "passenger": rate providers of my completed trips; as = "provider": rate passengers of my rides. */
export async function RatingsPage({ as }: { as: "passenger" | "provider" }) {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [{ data: received }, { data: given }] = await Promise.all([
    supabase.from("ratings").select("score, comment, created_at, safety_compliant").eq("ratee_id", s.userId).order("created_at", { ascending: false }).limit(50),
    supabase.from("ratings").select("ride_passenger_id").eq("rater_id", s.userId),
  ]);
  const ratedTrips = new Set((given ?? []).map((g) => g.ride_passenger_id));
  let pending: { tripId: string; label: string }[] = [];
  if (as === "passenger") {
    const { data } = await supabase.rpc("get_my_bookings");
    pending = ((data ?? []) as { trip_id: string | null; trip_status: string | null; destination_name: string; provider_name: string; departure_at: string }[])
      .filter((b) => b.trip_id && b.trip_status === "completed" && !ratedTrips.has(b.trip_id))
      .map((b) => ({ tripId: b.trip_id!, label: `${b.provider_name} · → ${b.destination_name} · ${dateTime(b.departure_at)}` }));
  } else {
    const { data: rides } = await supabase.from("rides").select("id, destination_name, departure_at").eq("provider_id", s.userId).in("status", ["completed", "in_progress"]).order("departure_at", { ascending: false }).limit(20);
    for (const r of rides ?? []) {
      const { data: reqs } = await supabase.rpc("get_ride_requests_for_provider", { p_ride_id: r.id });
      ((reqs ?? []) as { trip_id: string | null; trip_status: string | null; passenger_name: string }[])
        .filter((q) => q.trip_id && q.trip_status === "completed" && !ratedTrips.has(q.trip_id))
        .forEach((q) => pending.push({ tripId: q.trip_id!, label: `${q.passenger_name} · → ${r.destination_name} · ${dateTime(r.departure_at)}` }));
    }
  }
  const rows = received ?? [];
  return (
    <>
      <PageHeader title="Ratings" />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:w-96">
        <StatCard label="Your rating" value={`${Number(s.profile.rating_avg).toFixed(2)} ★`} />
        <StatCard label="Ratings received" value={s.profile.rating_count} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Waiting for your rating</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {pending.length === 0 ? <p className="text-sm text-slate-500">You are all caught up.</p> : pending.map((p) => <RateTrip key={p.tripId} tripId={p.tripId} label={p.label} askSafety={as === "passenger"} />)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>What others said</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {rows.length === 0 ? <EmptyState title="No ratings yet" /> : rows.map((r, i) => (
              <div key={i} className="rounded-xl bg-slate-50 p-3 text-sm"><span className="text-amber-500">{"★".repeat(r.score)}{"☆".repeat(5 - r.score)}</span>
                {r.comment && <p className="mt-1">{r.comment}</p>}<p className="text-xs text-slate-400">{dateTime(r.created_at)}</p></div>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

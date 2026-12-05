import { redirect } from "next/navigation";
import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Active journey" };

/** Sends the passenger to the live view of their in-progress (or next confirmed) journey. */
export default async function ActiveJourney() {
  await requireSession();
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("get_my_bookings");
  const all = (data ?? []) as { ride_id: string; ride_status: string; trip_status: string | null; departure_at: string; origin_name: string; destination_name: string }[];
  const live = all.find((b) => b.ride_status === "in_progress" && (b.trip_status === "confirmed" || b.trip_status === "picked_up"));
  if (live) redirect(`/passenger/rides/${live.ride_id}`);
  const next = all.filter((b) => b.ride_status === "scheduled" && b.trip_status === "confirmed").sort((a, b) => a.departure_at.localeCompare(b.departure_at))[0];
  return (
    <>
      <PageHeader title="Active Journey" />
      <EmptyState title="No journey in progress"
        description={next ? `Your next confirmed ride, ${next.origin_name} → ${next.destination_name}, departs ${dateTime(next.departure_at)}. Live tracking appears when the rider starts the trip.` : "When a rider starts a trip you are booked on, live location, trip codes and SOS appear here."}
        action={next ? <Button asChild size="sm"><Link href={`/passenger/rides/${next.ride_id}`}>View booking</Link></Button> : undefined} />
    </>
  );
}

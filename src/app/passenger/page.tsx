import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { passengerPresets } from "@/lib/data/passenger";
import { dateTime, pkr } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SearchForm } from "./search-form";

export const metadata = { title: "Passenger" };

type Booking = { request_id: string; request_status: string; ride_id: string; ride_status: string; departure_at: string; origin_name: string; destination_name: string; provider_name: string; quoted_contribution: number; trip_status: string | null };

export default async function PassengerHome() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [presets, { data: bookings }, { data: popular }, { data: suggestions }] = await Promise.all([
    passengerPresets(s.userId),
    supabase.rpc("get_my_bookings"),
    supabase.rpc("popular_destinations", { p_campus_id: s.profile.campus_id, p_limit: 6 }),
    supabase.rpc("commute_suggestions", { p_days_ahead: 3 }),
  ]);
  const all = (bookings ?? []) as Booking[];
  const active = all.find((b) => b.ride_status === "in_progress" && (b.trip_status === "confirmed" || b.trip_status === "picked_up"));
  const upcoming = all.filter((b) => b.ride_status === "scheduled" && ["pending", "accepted"].includes(b.request_status)).sort((a, b) => a.departure_at.localeCompare(b.departure_at)).slice(0, 5);
  type Sugg = { ride_id: string; departure_at: string; destination_name: string; provider_name: string; per_seat_contribution: number; seats_available: number };
  const sugg = [...new Map(((suggestions ?? []) as Sugg[]).map((x) => [x.ride_id, x])).values()].slice(0, 5);
  return (
    <>
      <PageHeader title={`Hi, ${s.profile.full_name.split(" ")[0]}`} description="Find a seat with verified students and staff heading your way." />
      {active && (
        <Link href={`/passenger/rides/${active.ride_id}`} className="mb-4 block rounded-2xl bg-emerald-600 p-4 text-white shadow">
          <p className="text-sm opacity-90">Journey in progress</p>
          <p className="text-lg font-semibold">{active.origin_name} → {active.destination_name}</p>
          <p className="text-sm">with {active.provider_name} · tap for live location and trip codes</p>
        </Link>
      )}
      <Card className="mb-6"><CardContent className="pt-5"><SearchForm presets={presets} initial={{}} compact /></CardContent></Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Upcoming bookings</CardTitle></CardHeader>
          <CardContent>
            {upcoming.length === 0 ? <EmptyState title="No upcoming bookings" action={<Button asChild size="sm"><Link href="/passenger/rides">Browse rides</Link></Button>} /> : (
              <ul className="divide-y">{upcoming.map((b) => (
                <li key={b.request_id}><Link href={`/passenger/rides/${b.ride_id}`} className="flex items-center justify-between gap-2 py-3">
                  <span className="text-sm"><b>{b.origin_name} → {b.destination_name}</b><span className="block text-slate-500">{dateTime(b.departure_at)} · {b.provider_name} · {pkr(b.quoted_contribution, { decimals: true })}</span></span>
                  <StatusBadge status={b.request_status} /></Link></li>))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Suggested for your commute</CardTitle></CardHeader>
          <CardContent>
            {sugg.length === 0 ? <EmptyState title="No suggestions yet" description="Save your regular commute and matching rides will appear here. Nothing is ever booked automatically." action={<Button asChild size="sm" variant="outline"><Link href="/passenger/commute">Set up commute</Link></Button>} /> : (
              <ul className="divide-y">{sugg.map((x) => (
                <li key={x.ride_id}><Link href={`/passenger/rides/${x.ride_id}`} className="flex items-center justify-between py-3 text-sm">
                  <span><b>{x.destination_name}</b><span className="block text-slate-500">{dateTime(x.departure_at)} · {x.provider_name} · {x.seats_available} seat(s)</span></span>
                  <span className="font-semibold text-emerald-700">{pkr(x.per_seat_contribution, { decimals: true })}</span></Link></li>))}
              </ul>
            )}
          </CardContent>
        </Card>
        {(popular ?? []).length > 0 && (
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle>Popular destinations (last 90 days)</CardTitle></CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {(popular as { destination_name: string; rides: number; avg_contribution: number }[]).map((p) => (
                <span key={p.destination_name} className="rounded-full bg-slate-100 px-3 py-1.5 text-sm">{p.destination_name} <span className="text-slate-500">· {p.rides} rides · avg {pkr(p.avg_contribution)}</span></span>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}

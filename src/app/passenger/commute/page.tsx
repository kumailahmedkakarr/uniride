import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { passengerPresets } from "@/lib/data/passenger";
import { presetPlaces } from "@/lib/data/places";
import { dateTime, pkr } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { CommuteManager } from "./commute-manager";

export const metadata = { title: "Recurring commute" };

export default async function Commute() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [{ data: commutes }, { data: sugg }, presets, { campuses }] = await Promise.all([
    supabase.from("recurring_commutes").select("*").eq("profile_id", s.userId).order("created_at"),
    supabase.rpc("commute_suggestions", { p_days_ahead: 7 }),
    passengerPresets(s.userId),
    presetPlaces(),
  ]);
  type Sugg = { commute_id: string; ride_id: string; departure_at: string; destination_name: string; provider_name: string; per_seat_contribution: number; seats_available: number; match_type: string };
  const suggestions = [...new Map(((sugg ?? []) as Sugg[]).map((x) => [x.ride_id, x])).values()];
  return (
    <>
      <PageHeader title="Recurring Commute" description="Tell URS when you usually travel. We suggest matching rides and notify you — you always choose and book yourself." />
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <CommuteManager userId={s.userId} commutes={commutes ?? []} presets={presets} campuses={campuses} defaultCampus={s.profile.campus_id} />
        <Card>
          <CardHeader><CardTitle>Matching rides this week</CardTitle><CardDescription>Never booked automatically.</CardDescription></CardHeader>
          <CardContent>
            {suggestions.length === 0 ? <EmptyState title="No matches yet" description="You'll be notified when a ride matching your commute is published." /> : (
              <ul className="divide-y">{suggestions.map((x) => (
                <li key={x.ride_id}><Link href={`/passenger/rides/${x.ride_id}`} className="flex items-center justify-between py-2 text-sm">
                  <span><b>{x.destination_name}</b><span className="block text-slate-500">{dateTime(x.departure_at)} · {x.provider_name}</span></span>
                  <span className="text-emerald-700">{pkr(x.per_seat_contribution, { decimals: true })}</span></Link></li>))}</ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, humanize, pkr } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Card } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LiveRefresh } from "@/components/shell/live-refresh";

export const metadata = { title: "My bookings" };

type B = { request_id: string; request_status: string; seats: number; quoted_contribution: number; payment_method: string; pickup_name: string; dropoff_name: string; ride_id: string; ride_status: string; departure_at: string; provider_name: string; vehicle: string; trip_status: string | null };

export default async function Bookings({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const s = await requireSession();
  const { tab = "upcoming" } = await searchParams;
  const supabase = await supabaseServer();
  const { data } = await supabase.rpc("get_my_bookings");
  const all = (data ?? []) as B[];
  const upcoming = all.filter((b) => ["scheduled", "in_progress"].includes(b.ride_status) && ["pending", "accepted"].includes(b.request_status));
  const rows = tab === "upcoming" ? upcoming.reverse() : all.filter((b) => !upcoming.includes(b));
  return (
    <>
      <LiveRefresh table="ride_requests" filter={`passenger_id=eq.${s.userId}`} />
      <PageHeader title="My Bookings" />
      <div className="mb-4 flex gap-2">{["upcoming", "past"].map((t) => <Button key={t} asChild size="sm" variant={tab === t ? "dark" : "outline"}><Link href={`?tab=${t}`}>{humanize(t)}</Link></Button>)}</div>
      {rows.length === 0 ? <EmptyState title="Nothing here" action={<Button asChild size="sm"><Link href="/passenger/find">Find a ride</Link></Button>} /> : (
        <Card className="overflow-hidden"><Table>
          <THead><TR><TH>Ride</TH><TH>Departure</TH><TH>Rider</TH><TH>Seats</TH><TH>Contribution</TH><TH>Request</TH><TH>Trip</TH></TR></THead>
          <TBody>{rows.map((b) => (
            <TR key={b.request_id}>
              <TD><Link className="font-medium hover:underline" href={`/passenger/rides/${b.ride_id}`}>{b.pickup_name} → {b.dropoff_name}</Link></TD>
              <TD className="whitespace-nowrap">{dateTime(b.departure_at)}</TD>
              <TD>{b.provider_name}<span className="block text-xs text-slate-500">{b.vehicle}</span></TD>
              <TD>{b.seats}</TD>
              <TD>{pkr(b.quoted_contribution, { decimals: true })}<span className="block text-xs text-slate-500">{humanize(b.payment_method)}</span></TD>
              <TD><StatusBadge status={b.request_status} /></TD>
              <TD>{b.trip_status ? <StatusBadge status={b.trip_status} /> : "—"}</TD>
            </TR>))}
          </TBody>
        </Table></Card>
      )}
    </>
  );
}

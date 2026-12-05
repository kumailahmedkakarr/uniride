import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, pkr } from "@/lib/format";
import { PageHeader, StatCard, EmptyState } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Ride provider" };

export default async function RiderHome() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [{ data: stats }, { data: rides }] = await Promise.all([
    supabase.rpc("provider_dashboard_stats"),
    supabase.from("rides").select("id, origin_name, destination_name, departure_at, seats_total, seats_available, status").eq("provider_id", s.userId).in("status", ["scheduled", "in_progress"]).order("departure_at").limit(5),
  ]);
  const st = (stats ?? {}) as Record<string, number>;
  return (
    <>
      <PageHeader title={`Hi, ${s.profile.full_name.split(" ")[0]}`} description="Offer seats on journeys you are already making and share the petrol cost."
        actions={<Button asChild><Link href="/rider/offer">Offer a ride</Link></Button>} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Approved vehicles" value={st.vehicles_approved ?? 0} href="/rider/vehicles" />
        <StatCard label="Pending approvals" value={st.vehicles_pending ?? 0} href="/rider/vehicles" tone={(st.vehicles_pending ?? 0) > 0 ? "warn" : "default"} />
        <StatCard label="Active rides" value={st.rides_active ?? 0} href="/rider/rides" />
        <StatCard label="Booking requests" value={st.pending_requests ?? 0} href="/rider/requests" tone={(st.pending_requests ?? 0) > 0 ? "warn" : "default"} />
        <StatCard label="Completed rides" value={st.rides_completed ?? 0} href="/rider/history" />
        <StatCard label="Passenger contributions" value={pkr(st.gross_contributions, { decimals: true })} href="/rider/earnings" />
        <StatCard label="Platform commission" value={pkr(st.commission_total, { decimals: true })} />
        <StatCard label="Outstanding commission" value={pkr(st.commission_outstanding, { decimals: true })} href="/rider/commission" tone={(st.commission_overdue ?? 0) > 0 ? "bad" : (st.commission_outstanding ?? 0) > 0 ? "warn" : "default"} />
        <StatCard label="Wallet balance" value={pkr(st.wallet_balance, { decimals: true })} href="/rider/wallet" />
        <StatCard label="Rating" value={`${Number(st.rating_avg ?? 0).toFixed(2)} ★`} hint={`${st.rating_count ?? 0} ratings`} href="/rider/ratings" />
      </div>
      <Card className="mt-6">
        <CardHeader><CardTitle>Upcoming & active rides</CardTitle></CardHeader>
        <CardContent>
          {(rides ?? []).length === 0 ? <EmptyState title="No upcoming rides" description="Publish a ride for your next trip to campus." action={<Button asChild size="sm"><Link href="/rider/offer">Offer a ride</Link></Button>} /> : (
            <ul className="divide-y">
              {(rides ?? []).map((r) => (
                <li key={r.id}><Link href={`/rider/rides/${r.id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-slate-50">
                  <span><span className="font-medium">{r.origin_name} → {r.destination_name}</span><span className="block text-sm text-slate-500">{dateTime(r.departure_at)} · {r.seats_total - r.seats_available}/{r.seats_total} seats booked</span></span>
                  <StatusBadge status={r.status} />
                </Link></li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

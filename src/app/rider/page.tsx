import Link from "next/link";
import { Power, Plus } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, pkr } from "@/lib/format";
import { PageHeader, StatCard, EmptyState } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RiderAnnouncementsPanel } from "@/components/ride/authenticated-announcements";

export const metadata = { title: "Ride provider" };

export default async function RiderHome() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [{ data: stats }, { data: rides }, { data: vehicles }] = await Promise.all([
    supabase.rpc("provider_dashboard_stats"),
    supabase.from("rides").select("id, origin_name, destination_name, departure_at, seats_total, seats_available, status").eq("provider_id", s.userId).in("status", ["scheduled", "in_progress"]).order("departure_at").limit(3),
    supabase.from("vehicles").select("id, make, model, plate_number, category_code, passenger_capacity").eq("owner_id", s.userId).eq("status", "approved"),
  ]);
  const st = (stats ?? {}) as Record<string, number>;
  const hasVehicle = (st.vehicles_approved ?? 0) > 0 || (st.vehicles_pending ?? 0) > 0;
  return (
    <>
      <PageHeader
        title={`Hi, ${s.profile.full_name.split(" ")[0]}`}
        description="Offer spare seats on journeys you are already making."
        actions={
          <>
            <Button asChild size="sm" variant="outline">
              <Link href="/rider/online">
                <Power className="size-4" />
                Go online
              </Link>
            </Button>
            <Button asChild size="sm" variant="brand">
              <Link href="/rider/offer">
                <Plus className="size-4" />
                Offer a ride
              </Link>
            </Button>
          </>
        }
      />
      {!hasVehicle && (
        <Card className="mb-4 border-emerald-200 bg-emerald-50/60">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Activate your Rider account under this profile</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <p className="text-slate-600">
              Register your bike or car and upload your driving licence to offer rides. You can still switch back to Passenger mode anytime to book rides.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" variant="brand">
                <Link href="/rider/vehicles/new">Register bike / car</Link>
              </Button>
              {s.profile.licence_status !== "verified" && (
                <Button asChild size="sm" variant="outline">
                  <Link href="/rider/profile">Upload driving licence</Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Approved vehicles" value={st.vehicles_approved ?? 0} href="/rider/vehicles" />
        <StatCard label="Booking requests" value={st.pending_requests ?? 0} href="/rider/requests" tone={(st.pending_requests ?? 0) > 0 ? "warn" : "default"} />
        <StatCard label="Active rides" value={st.rides_active ?? 0} href="/rider/rides" />
        <StatCard label="Wallet balance" value={pkr(st.wallet_balance, { decimals: true })} href="/rider/wallet" />
        <StatCard label="Outstanding dues" value={pkr(st.commission_outstanding, { decimals: true })} href="/rider/commission" tone={(st.commission_overdue ?? 0) > 0 ? "bad" : (st.commission_outstanding ?? 0) > 0 ? "warn" : "default"} />
        <StatCard label="Completed rides" value={st.rides_completed ?? 0} href="/rider/history" />
        <StatCard label="Contributions" value={pkr(st.gross_contributions, { decimals: true })} href="/rider/earnings" />
        <StatCard label="Commission" value={pkr(st.commission_total, { decimals: true })} />
        <StatCard label="Pending approvals" value={st.vehicles_pending ?? 0} href="/rider/vehicles" tone={(st.vehicles_pending ?? 0) > 0 ? "warn" : "default"} />
        <StatCard label="Rating" value={`${Number(st.rating_avg ?? 0).toFixed(2)} ★`} hint={`${st.rating_count ?? 0} ratings`} href="/rider/ratings" />
      </div>
      <Card className="mt-4">
        <CardHeader className="pb-2"><CardTitle>Upcoming &amp; active rides</CardTitle></CardHeader>
        <CardContent>
          {(rides ?? []).length === 0 ? (
            <EmptyState
              title="No upcoming rides"
              description="Publish a scheduled ride or go online for Ride Now requests."
              action={<Button asChild size="sm" variant="brand"><Link href="/rider/offer">Offer a ride</Link></Button>}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {(rides ?? []).map((r) => (
                <li key={r.id}>
                  <Link href={`/rider/rides/${r.id}`} className="flex items-center justify-between gap-3 py-3 transition-colors hover:bg-slate-50">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-slate-900">{r.origin_name} → {r.destination_name}</span>
                      <span className="mt-0.5 block text-xs tabular-nums text-slate-500">
                        {dateTime(r.departure_at)} · {r.seats_total - r.seats_available}/{r.seats_total} seats booked
                      </span>
                    </span>
                    <StatusBadge status={r.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <RiderAnnouncementsPanel userId={s.userId} vehicles={vehicles ?? []} />
    </>
  );
}

import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { resolveCampus } from "@/lib/auth/admin-scope";
import { supabaseServer } from "@/lib/supabase/server";
import { pkr } from "@/lib/format";
import { PageHeader, StatCard, Alert } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CampusPicker } from "@/components/admin/campus-picker";
import { TrendChart, BarsChart } from "@/components/charts/charts";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

export const metadata = { title: "Admin overview" };

type Stats = Record<string, number>;

export default async function AdminOverview({ searchParams }: { searchParams: Promise<{ campus?: string; days?: string }> }) {
  const s = await requireAdmin();
  const sp = await searchParams;
  const campus = resolveCampus(s, sp.campus);
  const days = [7, 30, 90].includes(Number(sp.days)) ? Number(sp.days) : 30;
  const supabase = await supabaseServer();
  const [{ data: stats, error }, { data: series }, { data: popular }, { data: campuses }, { data: breakdown }] = await Promise.all([
    supabase.rpc("admin_overview_stats", { p_campus_id: campus }),
    supabase.rpc("admin_timeseries", { p_days: days, p_campus_id: campus }),
    supabase.rpc("popular_destinations", { p_campus_id: campus, p_limit: 8 }),
    supabase.from("campuses").select("id, name").order("name"),
    supabase.rpc("admin_campus_breakdown"),
  ]);
  const { data: instant } = await supabase.rpc("admin_instant_stats", { p_campus_id: campus });
  const inst = (instant ?? {}) as Stats;
  const st = (stats ?? {}) as Stats;
  const chart = ((series ?? []) as Record<string, number | string>[]).map((r) => ({ ...r, label: String(r.day).slice(5) }));

  return (
    <>
      <PageHeader title="Overview" description="Live figures from the database. Test-mode payments are excluded from revenue."
        actions={<CampusPicker campuses={(campuses ?? []).filter((c) => s.isSuperAdmin || s.adminCampusIds.includes(c.id))} value={campus} allowAll={s.isSuperAdmin} extra={{ days: String(days) }} />} />
      {error && <Alert tone="error" title="Could not load statistics">{error.message}</Alert>}
      {(st.active_sos ?? 0) > 0 && <Alert tone="error" title={`${st.active_sos} active SOS alert(s)`} className="mb-4"><Link className="font-semibold underline" href="/admin/emergency">Open emergency monitoring</Link></Alert>}

      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Riders online now" value={inst.drivers_online ?? 0} tone="good" />
        <StatCard label="Ride-now requests searching" value={inst.searching ?? 0} tone={(inst.searching ?? 0) > 0 ? "warn" : "default"} />
        <StatCard label="Ride-now matched (7 days)" value={inst.accepted_7d ?? 0} />
        <StatCard label="Ride-now unmatched (7 days)" value={inst.expired_7d ?? 0} hint="Expired with no rider" />
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <StatCard label="Total users" value={st.total_users ?? 0} href="/admin/users" />
        <StatCard label="Students" value={st.students ?? 0} />
        <StatCard label="Staff" value={st.staff ?? 0} />
        <StatCard label="Verified users" value={st.verified_users ?? 0} tone="good" />
        <StatCard label="Pending verification" value={st.pending_verification ?? 0} tone={(st.pending_verification ?? 0) > 0 ? "warn" : "default"} href="/admin/verification/students" />
        <StatCard label="Suspended accounts" value={st.suspended_accounts ?? 0} tone={(st.suspended_accounts ?? 0) > 0 ? "bad" : "default"} href="/admin/users?status=suspended" />
        <StatCard label="Registered bikes" value={st.bikes ?? 0} href="/admin/vehicles?category=bike" />
        <StatCard label="Registered cars" value={st.cars ?? 0} href="/admin/vehicles?category=car" />
        <StatCard label="Vehicles to review" value={st.vehicles_under_review ?? 0} tone={(st.vehicles_under_review ?? 0) > 0 ? "warn" : "default"} href="/admin/vehicles?status=under_review" />
        <StatCard label="Active ride providers" value={st.active_providers ?? 0} />
        <StatCard label="Active rides" value={st.active_rides ?? 0} href="/admin/rides?status=scheduled" />
        <StatCard label="Completed rides" value={st.completed_rides ?? 0} />
        <StatCard label="Cancelled rides" value={st.cancelled_rides ?? 0} />
        <StatCard label="Ride contributions" value={pkr(st.total_contributions)} />
        <StatCard label="Registration fees" value={pkr(st.registration_revenue)} href="/admin/registration-payments" />
        <StatCard label="Platform commission" value={pkr(st.platform_commission)} tone="good" href="/admin/commission" />
        <StatCard label="Outstanding commission" value={pkr(st.outstanding_commission)} tone={(st.outstanding_commission ?? 0) > 0 ? "warn" : "default"} href="/admin/dues" />
        <StatCard label="Payments to verify" value={st.payments_to_verify ?? 0} href="/admin/registration-payments?status=pending_verification" />
      </div>
      {(st.test_payments_total ?? 0) > 0 && <p className="mt-2 text-xs text-violet-700">Sandbox test payments recorded: {pkr(st.test_payments_total)} (not counted as revenue)</p>}

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Ride demand — last {days} days</CardTitle>
            <div className="flex gap-1 text-xs">
              {[7, 30, 90].map((d) => (
                <Link key={d} href={`/admin?days=${d}${campus ? `&campus=${campus}` : ""}`} className={`rounded-lg px-2 py-1 ${d === days ? "bg-slate-900 text-white" : "bg-slate-100"}`}>{d}d</Link>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            <TrendChart data={chart} series={[{ key: "rides_created", label: "Rides offered" }, { key: "bookings", label: "Booking requests", color: "b" }, { key: "rides_completed", label: "Completed", color: "c" }]} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Popular destinations (90 days)</CardTitle></CardHeader>
          <CardContent>
            {(popular ?? []).length === 0 ? <p className="text-sm text-slate-500">No rides yet.</p> : (
              <ul className="space-y-2">
                {(popular as { destination_name: string; rides: number; avg_contribution: number }[]).map((p) => (
                  <li key={p.destination_name} className="flex items-center justify-between text-sm">
                    <span className="truncate">{p.destination_name}</span>
                    <span className="shrink-0 text-slate-500">{p.rides} rides · avg {pkr(p.avg_contribution)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Financial summary — last {days} days</CardTitle></CardHeader>
          <CardContent>
            <BarsChart data={chart} xKey="label" series={[{ key: "contributions", label: "Contributions (Rs.)", color: "b" }, { key: "commission", label: "Commission (Rs.)" }]} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Campus-wise</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <THead><tr><TH>Campus</TH><TH>Users</TH><TH>Providers</TH><TH>Rides</TH></tr></THead>
              <TBody>
                {((breakdown ?? []) as { campus_id: string; campus_name: string; users: number; providers: number; rides_completed: number }[]).map((c) => (
                  <TR key={c.campus_id}><TD>{c.campus_name}</TD><TD>{c.users}</TD><TD>{c.providers}</TD><TD>{c.rides_completed}</TD></TR>
                ))}
              </TBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

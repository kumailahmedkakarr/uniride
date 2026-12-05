import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { resolveCampus } from "@/lib/auth/admin-scope";
import { supabaseServer } from "@/lib/supabase/server";
import { pkr } from "@/lib/format";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CampusPicker } from "@/components/admin/campus-picker";
import { TrendChart, BarsChart } from "@/components/charts/charts";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Reports" };

type Day = { day: string; rides_created: number; rides_completed: number; rides_cancelled: number; bookings: number; contributions: number; commission: number; new_users: number };

function weekly(rows: Day[]) {
  const out = new Map<string, Day>();
  rows.forEach((r) => {
    const d = new Date(r.day);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const k = d.toISOString().slice(0, 10);
    const a = out.get(k) ?? { day: k, rides_created: 0, rides_completed: 0, rides_cancelled: 0, bookings: 0, contributions: 0, commission: 0, new_users: 0 };
    (Object.keys(a) as (keyof Day)[]).filter((x) => x !== "day").forEach((x) => ((a[x] as number) += Number(r[x])));
    out.set(k, a);
  });
  return [...out.values()];
}

export default async function Reports({ searchParams }: { searchParams: Promise<{ campus?: string; period?: string }> }) {
  const s = await requireAdmin();
  const sp = await searchParams;
  const campus = resolveCampus(s, sp.campus);
  const period = sp.period === "monthly" ? "monthly" : sp.period === "weekly" ? "weekly" : "daily";
  const days = period === "monthly" ? 365 : period === "weekly" ? 84 : 30;
  const supabase = await supabaseServer();
  const [{ data }, { data: campuses }] = await Promise.all([
    supabase.rpc("admin_timeseries", { p_days: days, p_campus_id: campus }),
    supabase.from("campuses").select("id, name"),
  ]);
  const daily = ((data ?? []) as Day[]).map((r) => ({ ...r, contributions: Number(r.contributions), commission: Number(r.commission) }));
  let rows: Day[] = daily;
  if (period === "weekly") rows = weekly(daily);
  if (period === "monthly") {
    const m = new Map<string, Day>();
    daily.forEach((r) => {
      const k = r.day.slice(0, 7);
      const a = m.get(k) ?? { day: k, rides_created: 0, rides_completed: 0, rides_cancelled: 0, bookings: 0, contributions: 0, commission: 0, new_users: 0 };
      (Object.keys(a) as (keyof Day)[]).filter((x) => x !== "day").forEach((x) => ((a[x] as number) += Number(r[x])));
      m.set(k, a);
    });
    rows = [...m.values()];
  }
  const totals = rows.reduce((a, r) => ({ rides: a.rides + Number(r.rides_completed), bookings: a.bookings + Number(r.bookings), contrib: a.contrib + r.contributions, comm: a.comm + r.commission, users: a.users + Number(r.new_users) }), { rides: 0, bookings: 0, contrib: 0, comm: 0, users: 0 });
  const chart = rows.map((r) => ({ ...r, label: period === "monthly" ? r.day : r.day.slice(5) }));
  const qs = new URLSearchParams({ period, ...(campus ? { campus } : {}) }).toString();

  return (
    <>
      <PageHeader title="Reports and Analytics"
        actions={<>
          <CampusPicker campuses={(campuses ?? []).filter((c) => s.isSuperAdmin || s.adminCampusIds.includes(c.id))} value={campus} allowAll={s.isSuperAdmin} extra={{ period }} />
          <Button asChild variant="outline"><a href={`/admin/reports/export?${qs}`}>Export CSV</a></Button>
        </>} />
      <div className="mb-4 flex gap-1 text-sm">
        {["daily", "weekly", "monthly"].map((p) => (
          <Link key={p} href={`?period=${p}${campus ? `&campus=${campus}` : ""}`} className={`rounded-lg px-3 py-1.5 capitalize ${p === period ? "bg-slate-900 text-white" : "bg-white ring-1 ring-slate-200"}`}>{p}</Link>
        ))}
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        {[["Completed rides", totals.rides], ["Booking requests", totals.bookings], ["Contributions", pkr(totals.contrib)], ["Commission", pkr(totals.comm)], ["New users", totals.users]].map(([l, v]) => (
          <div key={l as string} className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs uppercase text-slate-500">{l}</p><p className="mt-1 text-xl font-bold">{v}</p></div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Rides</CardTitle></CardHeader><CardContent>
          <TrendChart data={chart} series={[{ key: "rides_created", label: "Offered" }, { key: "rides_completed", label: "Completed", color: "b" }, { key: "rides_cancelled", label: "Cancelled", color: "d" }]} />
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Money (excludes test payments)</CardTitle></CardHeader><CardContent>
          <BarsChart data={chart} xKey="label" series={[{ key: "contributions", label: "Contributions", color: "b" }, { key: "commission", label: "Commission" }]} />
        </CardContent></Card>
      </div>
      <Card className="mt-4"><CardContent className="pt-5">
        <Table><THead><tr><TH>Period</TH><TH>Offered</TH><TH>Completed</TH><TH>Cancelled</TH><TH>Bookings</TH><TH>Contributions</TH><TH>Commission</TH><TH>New users</TH></tr></THead>
          <TBody>{[...rows].reverse().map((r) => (
            <TR key={r.day}><TD>{r.day}</TD><TD>{r.rides_created}</TD><TD>{r.rides_completed}</TD><TD>{r.rides_cancelled}</TD><TD>{r.bookings}</TD><TD>{pkr(r.contributions)}</TD><TD>{pkr(r.commission)}</TD><TD>{r.new_users}</TD></TR>
          ))}</TBody></Table>
      </CardContent></Card>
    </>
  );
}

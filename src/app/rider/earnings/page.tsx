import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateOnly, pkr } from "@/lib/format";
import { PageHeader, StatCard, EmptyState } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BarsChart } from "@/components/charts/charts";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";

export const metadata = { title: "Earnings" };

/** Figures come from recorded, succeeded contribution payments and commission rows only. */
export default async function Earnings() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const { data } = await supabase.from("commissions").select("id, gross_amount, commission_amount, collection, status, created_at, rides(origin_name, destination_name)")
    .eq("provider_id", s.userId).order("created_at", { ascending: false }).limit(1000);
  type Row = { id: string; gross_amount: number; commission_amount: number; collection: string; status: string; created_at: string; rides: { origin_name: string; destination_name: string } | null };
  const rows = (data ?? []) as unknown as Row[];
  const gross = rows.reduce((a, r) => a + Number(r.gross_amount), 0);
  const comm = rows.filter((r) => r.status !== "waived").reduce((a, r) => a + Number(r.commission_amount), 0);
  const cash = rows.filter((r) => r.collection === "cash_liability").reduce((a, r) => a + Number(r.gross_amount), 0);
  const months = new Map<string, number>();
  for (let i = 5; i >= 0; i--) { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); months.set(d.toISOString().slice(0, 7), 0); }
  rows.forEach((r) => { const k = r.created_at.slice(0, 7); if (months.has(k)) months.set(k, months.get(k)! + Number(r.gross_amount) - Number(r.commission_amount)); });
  return (
    <>
      <PageHeader title="Earnings" description="Passenger contributions towards petrol for completed trips, net of platform commission." />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total contributions" value={pkr(gross, { decimals: true })} />
        <StatCard label="Platform commission" value={pkr(comm, { decimals: true })} />
        <StatCard label="Net received" value={pkr(gross - comm, { decimals: true })} />
        <StatCard label="Collected in cash" value={pkr(cash, { decimals: true })} hint="Commission on these is owed to URS" />
      </div>
      <Card className="mb-6"><CardHeader><CardTitle>Net per month</CardTitle></CardHeader><CardContent>
        <BarsChart data={[...months].map(([m, v]) => ({ month: m, net: Math.round(v * 100) / 100 }))} xKey="month" series={[{ key: "net", label: "Net (Rs.)" }]} />
      </CardContent></Card>
      {rows.length === 0 ? <EmptyState title="No completed trips yet" /> : (
        <Card className="overflow-hidden"><Table>
          <THead><TR><TH>Date</TH><TH>Trip</TH><TH>Contribution</TH><TH>Commission</TH><TH>Net</TH></TR></THead>
          <TBody>{rows.slice(0, 100).map((r) => (
            <TR key={r.id}><TD>{dateOnly(r.created_at)}</TD><TD>{r.rides ? `${r.rides.origin_name} → ${r.rides.destination_name}` : "—"}</TD>
              <TD>{pkr(r.gross_amount, { decimals: true })}</TD><TD>{pkr(r.commission_amount, { decimals: true })}</TD><TD>{pkr(Number(r.gross_amount) - Number(r.commission_amount), { decimals: true })}</TD></TR>))}
          </TBody>
        </Table></Card>
      )}
    </>
  );
}

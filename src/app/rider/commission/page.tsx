import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateOnly, pkr } from "@/lib/format";
import { PageHeader, StatCard, Alert, EmptyState } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { StatusBadge } from "@/components/ui/badge";
import { CommissionActions } from "./commission-actions";

export const metadata = { title: "Commission & dues" };

export default async function Commission() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [{ data: comms }, { data: disputes }, { data: wallet }, { data: settings }] = await Promise.all([
    supabase.from("commissions").select("id, ride_id, gross_amount, rate, commission_amount, collection, status, due_at, settled_at, created_at, rides(origin_name, destination_name, departure_at)")
      .eq("provider_id", s.userId).order("created_at", { ascending: false }).limit(200),
    supabase.from("commission_disputes").select("id, commission_id, reason, status, resolution_notes, created_at").eq("provider_id", s.userId).order("created_at", { ascending: false }),
    supabase.from("wallets").select("balance").eq("profile_id", s.userId).maybeSingle(),
    supabase.from("admin_settings").select("key, value").in("key", ["commission.rate_percent", "commission.due_days", "commission.grace_days"]),
  ]);
  const st = Object.fromEntries((settings ?? []).map((x) => [x.key, x.value]));
  type C = { id: string; gross_amount: number; rate: number; commission_amount: number; collection: string; status: string; due_at: string | null; settled_at: string | null; created_at: string; rides: { origin_name: string; destination_name: string; departure_at: string } | null };
  const list = (comms ?? []) as unknown as C[];
  const outstanding = list.filter((c) => c.status === "outstanding");
  const now = Date.now();
  const overdue = outstanding.filter((c) => c.due_at && new Date(c.due_at).getTime() < now);
  const sum = (xs: C[]) => xs.reduce((a, c) => a + Number(c.commission_amount), 0);
  const openDisputeIds = new Set((disputes ?? []).filter((d) => d.status === "open").map((d) => d.commission_id));

  return (
    <>
      <PageHeader title="Commission & Dues" description={`URS keeps ${st["commission.rate_percent"] ?? 10}% of each completed passenger contribution. For cash trips you collect the full amount and owe the commission; for digital trips it is deducted automatically.`} />
      {s.profile.provider_status === "suspended_dues" && <Alert tone="error" className="mb-4" title="Publishing suspended">Settle your overdue commission below — your account reactivates automatically once nothing verified is overdue. Disputed amounts never count towards suspension.</Alert>}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Outstanding" value={pkr(sum(outstanding), { decimals: true })} tone={outstanding.length ? "warn" : "default"} />
        <StatCard label="Overdue" value={pkr(sum(overdue), { decimals: true })} tone={overdue.length ? "bad" : "default"} hint={`Due ${st["commission.due_days"] ?? 7} days after a trip; ${st["commission.grace_days"] ?? 3} days grace`} />
        <StatCard label="Disputed" value={pkr(sum(list.filter((c) => c.status === "disputed")), { decimals: true })} />
        <StatCard label="Total paid to platform" value={pkr(sum(list.filter((c) => c.status === "settled")), { decimals: true })} />
      </div>
      <Card className="mb-6">
        <CardHeader><CardTitle>Pay outstanding commission</CardTitle><CardDescription>Choose the items to settle. Wallet balance: {pkr(wallet?.balance ?? 0, { decimals: true })}</CardDescription></CardHeader>
        <CardContent>
          {outstanding.length === 0 ? <EmptyState title="Nothing outstanding" description="You're all settled up." /> : (
            <CommissionActions walletBalance={Number(wallet?.balance ?? 0)} items={outstanding.map((c) => ({
              id: c.id, amount: Number(c.commission_amount), due_at: c.due_at, overdue: Boolean(c.due_at && new Date(c.due_at).getTime() < now),
              label: c.rides ? `${c.rides.origin_name} → ${c.rides.destination_name}, ${dateOnly(c.rides.departure_at)}` : "Trip", disputed: openDisputeIds.has(c.id),
            }))} userId={s.userId} />
          )}
        </CardContent>
      </Card>
      <Card className="mb-6 overflow-hidden">
        <CardHeader><CardTitle>Commission history</CardTitle></CardHeader>
        <Table>
          <THead><TR><TH>Trip</TH><TH>Contribution</TH><TH>Commission</TH><TH>Collected</TH><TH>Due</TH><TH>Status</TH></TR></THead>
          <TBody>{list.map((c) => (
            <TR key={c.id}>
              <TD>{c.rides ? `${c.rides.origin_name} → ${c.rides.destination_name}` : "—"}<span className="block text-xs text-slate-500">{dateOnly(c.created_at)}</span></TD>
              <TD>{pkr(c.gross_amount, { decimals: true })}</TD>
              <TD>{pkr(c.commission_amount, { decimals: true })} <span className="text-xs text-slate-500">({c.rate}%)</span></TD>
              <TD>{c.collection === "cash_liability" ? "Cash (you owe)" : "Deducted digitally"}</TD>
              <TD>{c.status === "settled" ? `Settled ${dateOnly(c.settled_at)}` : dateOnly(c.due_at)}</TD>
              <TD><StatusBadge status={c.status} /></TD>
            </TR>))}
          </TBody>
        </Table>
      </Card>
      {(disputes ?? []).length > 0 && (
        <Card>
          <CardHeader><CardTitle>Disputes</CardTitle></CardHeader>
          <CardContent><ul className="divide-y text-sm">{(disputes ?? []).map((d) => (
            <li key={d.id} className="py-3"><div className="flex items-center justify-between"><span>{dateOnly(d.created_at)}</span><StatusBadge status={d.status} /></div>
              <p className="text-slate-600">{d.reason}</p>{d.resolution_notes && <p className="mt-1 text-slate-500">Admin: {d.resolution_notes}</p>}</li>))}</ul>
          </CardContent>
        </Card>
      )}
    </>
  );
}

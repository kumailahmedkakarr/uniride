import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, humanize, pkr } from "@/lib/format";
import { PageHeader, EmptyState, StatCard } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { StatusBadge, TestBadge } from "@/components/ui/badge";
import { PayButton } from "../rides/[id]/pay-button";

export const metadata = { title: "Payments" };

export default async function Payments() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [{ data: pays }, { data: due }] = await Promise.all([
    supabase.from("payments").select("id, purpose, amount, method, provider, status, is_test, created_at, failure_reason").eq("payer_id", s.userId).order("created_at", { ascending: false }).limit(200),
    supabase.from("ride_passengers").select("id, ride_id, contribution_amount, completed_at, rides(origin_name, destination_name), payments(status, purpose)")
      .eq("passenger_id", s.userId).eq("status", "completed").eq("payment_method", "digital").order("completed_at", { ascending: false }).limit(50),
  ]);
  type Due = { id: string; ride_id: string; contribution_amount: number; completed_at: string; rides: { origin_name: string; destination_name: string } | null; payments: { status: string; purpose: string }[] };
  const unpaid = ((due ?? []) as unknown as Due[]).filter((t) => !t.payments.some((p) => p.purpose === "ride_contribution" && p.status === "succeeded"));
  const paidTotal = (pays ?? []).filter((p) => p.status === "succeeded" && p.purpose === "ride_contribution" && !p.is_test).reduce((a, p) => a + Number(p.amount), 0);
  return (
    <>
      <PageHeader title="Payments" description="Cash contributions are recorded when the rider confirms receipt. Online payments are processed by the payment gateway." />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="Contributions paid" value={pkr(paidTotal, { decimals: true })} hint="Excludes test payments" />
        <StatCard label="Payments due" value={unpaid.length} tone={unpaid.length ? "warn" : "default"} />
      </div>
      {unpaid.length > 0 && (
        <Card className="mb-6"><CardHeader><CardTitle>Due now</CardTitle></CardHeader><CardContent>
          <ul className="divide-y">{unpaid.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <Link href={`/passenger/rides/${t.ride_id}`} className="hover:underline">{t.rides ? `${t.rides.origin_name} → ${t.rides.destination_name}` : "Trip"}<span className="block text-slate-500">Completed {dateTime(t.completed_at)}</span></Link>
              <div className="w-56"><PayButton tripId={t.id} rideId={t.ride_id} amount={t.contribution_amount} /></div>
            </li>))}</ul>
        </CardContent></Card>
      )}
      {(pays ?? []).length === 0 ? <EmptyState title="No payments yet" /> : (
        <Card className="overflow-hidden"><Table>
          <THead><TR><TH>Date</TH><TH>For</TH><TH>Amount</TH><TH>Method</TH><TH>Status</TH></TR></THead>
          <TBody>{(pays ?? []).map((p) => (
            <TR key={p.id}><TD>{dateTime(p.created_at)}</TD><TD>{humanize(p.purpose)}</TD><TD>{pkr(p.amount, { decimals: true })}</TD>
              <TD>{humanize(p.method)} · {humanize(p.provider)} {p.is_test && <TestBadge />}</TD>
              <TD><StatusBadge status={p.status} />{p.failure_reason && <span className="block text-xs text-red-600">{p.failure_reason}</span>}</TD></TR>))}
          </TBody>
        </Table></Card>
      )}
    </>
  );
}

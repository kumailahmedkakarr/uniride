import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, pkr, humanize } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { RpcButton } from "@/components/ui/rpc-button";
import { SettingEditor } from "@/components/admin/setting-editor";
import { FilterBar } from "@/components/admin/filter-bar";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

export const metadata = { title: "Commission" };

export default async function CommissionPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireAdmin();
  const sp = await searchParams;
  const supabase = await supabaseServer();
  let q = supabase.from("commissions").select("*, profiles(id, full_name), rides(destination_name, departure_at)").order("created_at", { ascending: false }).limit(200);
  if (sp.status) q = q.eq("status", sp.status);
  if (sp.collection) q = q.eq("collection", sp.collection);
  const [{ data: settings }, { data: comms }, { data: disputes }] = await Promise.all([
    supabase.from("admin_settings").select("*").like("key", "commission.%").order("key"),
    q,
    supabase.from("commission_disputes").select("*, commissions(commission_amount, gross_amount), profiles!commission_disputes_provider_id_fkey(id, full_name)").order("created_at", { ascending: false }).limit(50),
  ]);
  const rows = (comms ?? []) as unknown as { id: string; gross_amount: number; rate: number; commission_amount: number; collection: string; status: string; due_at: string | null; created_at: string; profiles: { id: string; full_name: string }; rides: { destination_name: string; departure_at: string } }[];
  const disp = (disputes ?? []) as unknown as { id: string; reason: string; status: string; created_at: string; resolution_notes: string | null; commissions: { commission_amount: number; gross_amount: number }; profiles: { id: string; full_name: string } }[];

  return (
    <>
      <PageHeader title="Commission Management" description="Rate changes apply to rides published after the change; each ride stores the rate it was published with." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Commission rules</CardTitle><CardDescription>{s.isSuperAdmin ? "Validated by the database on save." : "Only super admins can change these."}</CardDescription></CardHeader>
          <CardContent>{(settings ?? []).map((st) => <SettingEditor key={st.key} settingKey={st.key} value={st.value} description={st.description} disabled={!s.isSuperAdmin} />)}</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Commission disputes</CardTitle><CardDescription>Disputed amounts never trigger suspension while open.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {disp.length === 0 ? <p className="text-sm text-slate-500">No disputes.</p> : disp.map((d) => (
              <div key={d.id} className="rounded-xl bg-slate-50 p-3 text-sm">
                <div className="flex justify-between"><Link className="font-medium hover:underline" href={`/admin/users/${d.profiles.id}`}>{d.profiles.full_name}</Link><StatusBadge status={d.status} /></div>
                <p className="mt-1">{pkr(d.commissions.commission_amount, { decimals: true })} on {pkr(d.commissions.gross_amount, { decimals: true })} — “{d.reason}”</p>
                <p className="text-xs text-slate-500">{dateTime(d.created_at)}{d.resolution_notes && ` · ${d.resolution_notes}`}</p>
                {d.status === "open" && (
                  <div className="mt-2 flex gap-2">
                    <RpcButton size="sm" fn="admin_resolve_dispute" args={{ p_dispute_id: d.id, p_uphold: true }} reasonArg="p_notes" label="Uphold (waive)" />
                    <RpcButton size="sm" variant="outline" fn="admin_resolve_dispute" args={{ p_dispute_id: d.id, p_uphold: false }} reasonArg="p_notes" label="Reject dispute" />
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
      <h2 className="mb-3 mt-8 text-lg font-semibold">Commission per ride</h2>
      <FilterBar values={sp} filters={[
        { name: "status", label: "Status", type: "select", options: ["outstanding", "settled", "disputed", "waived"].map((v) => [v, humanize(v)]) },
        { name: "collection", label: "Collection", type: "select", options: [["cash_liability", "Cash (liability)"], ["digital_deducted", "Digital (deducted)"]] },
      ]} />
      {rows.length === 0 ? <EmptyState title="No commission records" /> : (
        <div className="rounded-2xl border border-slate-200 bg-white">
          <Table>
            <THead><tr><TH>Date</TH><TH>Provider</TH><TH>Ride</TH><TH>Contribution</TH><TH>Rate</TH><TH>Commission</TH><TH>Collection</TH><TH>Due</TH><TH>Status</TH></tr></THead>
            <TBody>{rows.map((c) => (
              <TR key={c.id}>
                <TD className="whitespace-nowrap">{dateTime(c.created_at)}</TD>
                <TD><Link className="hover:underline" href={`/admin/users/${c.profiles.id}`}>{c.profiles.full_name}</Link></TD>
                <TD>→ {c.rides.destination_name}</TD>
                <TD>{pkr(c.gross_amount, { decimals: true })}</TD>
                <TD>{c.rate}%</TD>
                <TD className="font-semibold">{pkr(c.commission_amount, { decimals: true })}</TD>
                <TD>{humanize(c.collection)}</TD>
                <TD className="whitespace-nowrap">{c.due_at ? dateTime(c.due_at) : "—"}</TD>
                <TD><StatusBadge status={c.status} /></TD>
              </TR>
            ))}</TBody>
          </Table>
        </div>
      )}
    </>
  );
}

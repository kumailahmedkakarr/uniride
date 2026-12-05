import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, humanize, pkr } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { FilterBar } from "@/components/admin/filter-bar";
import { StatusBadge, TestBadge } from "@/components/ui/badge";
import { RpcButton } from "@/components/ui/rpc-button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

export const metadata = { title: "Payments" };

export default async function PaymentsAdmin({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireAdmin();
  const sp = await searchParams;
  const supabase = await supabaseServer();
  let q = supabase.from("payments").select("*, payer:profiles!payments_payer_id_fkey(full_name), payee:profiles!payments_payee_id_fkey(full_name)").order("created_at", { ascending: false }).limit(300);
  if (sp.purpose) q = q.eq("purpose", sp.purpose);
  if (sp.status) q = q.eq("status", sp.status);
  if (sp.method) q = q.eq("method", sp.method);
  if (sp.test === "1") q = q.eq("is_test", true);
  if (sp.test === "0") q = q.eq("is_test", false);
  const { data } = await q;
  const rows = (data ?? []) as unknown as { id: string; purpose: string; amount: number; method: string; provider: string; status: string; is_test: boolean; provider_ref: string | null; created_at: string; failure_reason: string | null; payer: { full_name: string }; payee: { full_name: string } | null }[];
  return (
    <>
      <PageHeader title="Payment Transactions" description="Every payment, from initiation to confirmation. Statuses change only through verified gateway webhooks or audited admin verification." />
      <FilterBar values={sp} filters={[
        { name: "purpose", label: "Purpose", type: "select", options: [["vehicle_registration", "Vehicle registration"], ["ride_contribution", "Ride contribution"], ["commission_settlement", "Commission settlement"]] },
        { name: "status", label: "Status", type: "select", options: ["initiated", "pending_verification", "succeeded", "failed", "cancelled", "refunded"].map((v) => [v, humanize(v)]) },
        { name: "method", label: "Method", type: "select", options: [["cash", "Cash"], ["digital", "Digital"], ["bank_transfer", "Bank transfer"]] },
        { name: "test", label: "Mode", type: "select", options: [["0", "Real only"], ["1", "Test only"]] },
      ]} />
      {rows.length === 0 ? <EmptyState title="No payments" /> : (
        <div className="rounded-2xl border border-slate-200 bg-white">
          <Table>
            <THead><tr><TH>Date</TH><TH>Purpose</TH><TH>Payer → Payee</TH><TH>Amount</TH><TH>Method</TH><TH>Status</TH><TH>Reference</TH><TH /></tr></THead>
            <TBody>{rows.map((p) => (
              <TR key={p.id}>
                <TD className="whitespace-nowrap">{dateTime(p.created_at)}</TD>
                <TD>{humanize(p.purpose)}</TD>
                <TD>{p.payer.full_name} → {p.payee?.full_name ?? "URS"}</TD>
                <TD>{pkr(p.amount, { decimals: true })} {p.is_test && <TestBadge />}</TD>
                <TD>{humanize(p.method)}<div className="text-xs text-slate-500">{p.provider}</div></TD>
                <TD><StatusBadge status={p.status} />{p.failure_reason && <div className="max-w-40 text-xs text-slate-500">{p.failure_reason}</div>}</TD>
                <TD className="font-mono text-xs">{p.provider_ref ?? "—"}</TD>
                <TD>{s.isSuperAdmin && p.status === "succeeded" && p.purpose === "ride_contribution" && p.method === "digital" &&
                  <RpcButton size="sm" variant="outline" fn="admin_refund_payment" args={{ p_payment_id: p.id }} reasonArg="p_reason" label="Refund" confirm="Issue the gateway refund first; this records it in the ledger and reverses the provider share and commission." />}</TD>
              </TR>
            ))}</TBody>
          </Table>
        </div>
      )}
    </>
  );
}

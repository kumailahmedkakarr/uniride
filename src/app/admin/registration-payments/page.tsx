import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { signAsUser } from "@/lib/storage-user";
import { dateTime, humanize, pkr } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { FilterBar } from "@/components/admin/filter-bar";
import { StatusBadge, TestBadge } from "@/components/ui/badge";
import { RpcButton } from "@/components/ui/rpc-button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

export const metadata = { title: "Registration payments" };

export default async function RegistrationPayments({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const supabase = await supabaseServer();
  let q = supabase.from("payments").select("*, profiles!payments_payer_id_fkey(full_name), vehicles(id, plate_number, category_code)")
    .eq("purpose", "vehicle_registration").order("created_at", { ascending: false }).limit(200);
  if (sp.status) q = q.eq("status", sp.status);
  if (sp.method) q = q.eq("method", sp.method);
  const { data } = await q;
  const rows = (data ?? []) as unknown as { id: string; amount: number; method: string; provider: string; status: string; is_test: boolean; receipt_path: string | null; provider_ref: string | null; created_at: string; failure_reason: string | null; profiles: { full_name: string }; vehicles: { id: string; plate_number: string; category_code: string } }[];
  const receipts = await signAsUser(supabase, "payment-receipts", rows.map((r) => r.receipt_path));

  return (
    <>
      <PageHeader title="Vehicle Registration Payments" description="Gateway payments are confirmed by signed webhooks. Manual receipts (bank transfer / cash at office) must be verified here." />
      <FilterBar values={sp} filters={[
        { name: "status", label: "Status", type: "select", options: [["pending_verification", "Awaiting verification"], ["succeeded", "Succeeded"], ["initiated", "Initiated"], ["failed", "Failed"], ["cancelled", "Cancelled"]] },
        { name: "method", label: "Method", type: "select", options: [["digital", "Digital"], ["bank_transfer", "Bank transfer"], ["cash", "Cash at office"]] },
      ]} />
      {rows.length === 0 ? <EmptyState title="No registration payments" /> : (
        <div className="rounded-2xl border border-slate-200 bg-white">
          <Table>
            <THead><tr><TH>Date</TH><TH>Payer</TH><TH>Vehicle</TH><TH>Amount</TH><TH>Method</TH><TH>Status</TH><TH>Receipt / ref</TH><TH /></tr></THead>
            <TBody>{rows.map((p) => (
              <TR key={p.id}>
                <TD className="whitespace-nowrap">{dateTime(p.created_at)}</TD>
                <TD>{p.profiles.full_name}</TD>
                <TD><Link className="font-mono hover:underline" href={`/admin/vehicles/${p.vehicles.id}`}>{p.vehicles.plate_number}</Link><div className="text-xs capitalize text-slate-500">{p.vehicles.category_code}</div></TD>
                <TD>{pkr(p.amount)} {p.is_test && <TestBadge />}</TD>
                <TD>{humanize(p.method)}<div className="text-xs text-slate-500">{p.provider}</div></TD>
                <TD><StatusBadge status={p.status} />{p.failure_reason && <div className="text-xs text-red-600">{p.failure_reason}</div>}</TD>
                <TD>{p.receipt_path && receipts[p.receipt_path] ? <a className="text-emerald-700 underline" target="_blank" rel="noreferrer" href={receipts[p.receipt_path]}>View receipt</a> : <span className="font-mono text-xs">{p.provider_ref ?? "—"}</span>}</TD>
                <TD>{p.status === "pending_verification" && (
                  <div className="flex gap-2">
                    <RpcButton size="sm" fn="admin_verify_payment" args={{ p_payment_id: p.id, p_approve: true }} label="Verify" confirm="Confirm the money was received?" />
                    <RpcButton size="sm" variant="destructive" fn="admin_verify_payment" args={{ p_payment_id: p.id, p_approve: false }} reasonArg="p_notes" label="Reject" />
                  </div>
                )}</TD>
              </TR>
            ))}</TBody>
          </Table>
        </div>
      )}
    </>
  );
}

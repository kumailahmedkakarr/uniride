import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { searchTerm } from "@/lib/storage-user";
import { dateOnly } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { FilterBar } from "@/components/admin/filter-bar";
import { StatusBadge } from "@/components/ui/badge";
import { RpcButton } from "@/components/ui/rpc-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

export const metadata = { title: "Vehicles" };

export default async function VehiclesAdmin({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const supabase = await supabaseServer();
  let q = supabase.from("vehicles").select("*, profiles!vehicles_owner_id_fkey(full_name, licence_status, verification_status)").order("updated_at", { ascending: false }).limit(200);
  if (sp.status) q = q.eq("status", sp.status);
  if (sp.category) q = q.eq("category_code", sp.category);
  const term = searchTerm(sp.q);
  if (term) q = q.or(`plate_normalized.ilike.*${term.toUpperCase().replace(/[^A-Z0-9]/g, "")}*,make.ilike.*${term}*,model.ilike.*${term}*`);
  const [{ data }, { data: licences }] = await Promise.all([
    q,
    supabase.from("identity_documents").select("profile_id, doc_number_masked, expires_on, created_at, profiles!identity_documents_profile_id_fkey(full_name)").eq("doc_type", "driving_licence").eq("status", "pending").order("created_at"),
  ]);
  const rows = (data ?? []) as unknown as { id: string; plate_number: string; make: string; model: string; model_year: number; category_code: string; status: string; updated_at: string; profiles: { full_name: string; licence_status: string; verification_status: string } }[];
  const pendingLic = (licences ?? []) as unknown as { profile_id: string; doc_number_masked: string; expires_on: string; profiles: { full_name: string } }[];

  return (
    <>
      <PageHeader title="Vehicle Management" description="Approve only vehicles with a paid registration fee, complete documents and a verified owner licence." />
      {pendingLic.length > 0 && (
        <Card className="mb-4">
          <CardHeader><CardTitle>Driving licences awaiting review ({pendingLic.length})</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {pendingLic.map((l) => (
              <div key={l.profile_id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span><Link className="font-medium hover:underline" href={`/admin/users/${l.profile_id}`}>{l.profiles.full_name}</Link> · <span className="font-mono">{l.doc_number_masked}</span> · expires {dateOnly(l.expires_on)}</span>
                <span className="flex gap-2">
                  <Link className="text-sm text-emerald-700 underline" href={`/admin/users/${l.profile_id}`}>View document</Link>
                  <RpcButton size="sm" fn="admin_review_licence" args={{ p_profile_id: l.profile_id, p_approve: true }} reasonArg="p_notes" reasonRequired={false} label="Approve" />
                  <RpcButton size="sm" variant="destructive" fn="admin_review_licence" args={{ p_profile_id: l.profile_id, p_approve: false }} reasonArg="p_notes" label="Reject" />
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
      <FilterBar values={sp} filters={[
        { name: "q", label: "Plate / make / model" },
        { name: "category", label: "Category", type: "select", options: [["bike", "Bike"], ["car", "Car"]] },
        { name: "status", label: "Status", type: "select", options: [["under_review", "Under review"], ["payment_pending", "Payment pending"], ["approved", "Approved"], ["rejected", "Rejected"], ["suspended", "Suspended"], ["draft", "Draft"]] },
      ]} />
      {rows.length === 0 ? <EmptyState title="No vehicles found" /> : (
        <div className="rounded-2xl border border-slate-200 bg-white">
          <Table>
            <THead><tr><TH>Plate</TH><TH>Vehicle</TH><TH>Owner</TH><TH>Owner checks</TH><TH>Status</TH><TH>Updated</TH></tr></THead>
            <TBody>{rows.map((v) => (
              <TR key={v.id}>
                <TD><Link className="font-mono font-semibold hover:underline" href={`/admin/vehicles/${v.id}`}>{v.plate_number}</Link></TD>
                <TD>{v.make} {v.model} {v.model_year}<div className="text-xs capitalize text-slate-500">{v.category_code}</div></TD>
                <TD>{v.profiles.full_name}</TD>
                <TD className="space-x-1"><StatusBadge status={v.profiles.verification_status} /><StatusBadge status={v.profiles.licence_status} /></TD>
                <TD><StatusBadge status={v.status} /></TD>
                <TD>{dateOnly(v.updated_at)}</TD>
              </TR>
            ))}</TBody>
          </Table>
        </div>
      )}
    </>
  );
}

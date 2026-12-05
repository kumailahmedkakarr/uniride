import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { searchTerm } from "@/lib/storage-user";
import { dateTime, humanize } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { FilterBar } from "@/components/admin/filter-bar";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

export const metadata = { title: "Audit logs" };

export default async function Audit({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = await requireAdmin();
  if (!s.isSuperAdmin) redirect("/admin");
  const sp = await searchParams;
  const supabase = await supabaseServer();
  let q = supabase.from("audit_logs").select("*, profiles(full_name)").order("created_at", { ascending: false }).limit(300);
  const term = searchTerm(sp.action);
  if (term) q = q.ilike("action", `%${term}%`);
  if (sp.entity) q = q.eq("entity_type", sp.entity);
  if (sp.entity_id) q = q.eq("entity_id", sp.entity_id);
  const { data } = await q;
  const rows = (data ?? []) as unknown as { id: number; action: string; entity_type: string; entity_id: string | null; details: object; created_at: string; profiles: { full_name: string } | null }[];
  return (
    <>
      <PageHeader title="Audit Logs" description="Append-only record of security-relevant actions. Entries cannot be edited or deleted." />
      <FilterBar values={sp} filters={[
        { name: "action", label: "Action contains" },
        { name: "entity", label: "Entity", type: "select", options: ["profile", "vehicle", "ride", "payment", "commission_dispute", "admin_setting", "campuses", "sos_alert", "complaint", "payout", "identity"].map((v) => [v, humanize(v)]) },
        { name: "entity_id", label: "Entity ID" },
      ]} />
      {rows.length === 0 ? <EmptyState title="No entries" /> : (
        <div className="rounded-2xl border border-slate-200 bg-white">
          <Table><THead><tr><TH>When</TH><TH>Actor</TH><TH>Action</TH><TH>Entity</TH><TH>Details</TH></tr></THead>
            <TBody>{rows.map((a) => (
              <TR key={a.id}><TD className="whitespace-nowrap">{dateTime(a.created_at)}</TD><TD>{a.profiles?.full_name ?? "System"}</TD><TD>{humanize(a.action)}</TD>
                <TD className="text-xs">{a.entity_type}<div className="font-mono text-slate-500">{a.entity_id}</div></TD>
                <TD className="max-w-md break-all font-mono text-xs text-slate-600">{JSON.stringify(a.details)}</TD></TR>
            ))}</TBody></Table>
        </div>
      )}
    </>
  );
}

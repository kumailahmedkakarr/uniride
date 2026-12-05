import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, humanize } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { FilterBar } from "@/components/admin/filter-bar";
import { Card, CardContent } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { RpcButton } from "@/components/ui/rpc-button";

export const metadata = { title: "Complaints" };

export default async function ComplaintsAdmin({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const supabase = await supabaseServer();
  let q = supabase.from("complaints").select("*, reporter:profiles!complaints_reporter_id_fkey(id, full_name), against:profiles!complaints_against_user_id_fkey(id, full_name), rides(destination_name, departure_at)").order("created_at", { ascending: false }).limit(100);
  q = q.in("status", sp.status ? [sp.status] : ["open", "in_review"]);
  if (sp.category) q = q.eq("category", sp.category);
  const [{ data }, { count: openDisputes }] = await Promise.all([q, supabase.from("commission_disputes").select("id", { count: "exact", head: true }).eq("status", "open")]);
  const rows = (data ?? []) as unknown as { id: string; category: string; description: string; status: string; resolution: string | null; created_at: string; reporter: { id: string; full_name: string }; against: { id: string; full_name: string } | null; rides: { destination_name: string; departure_at: string } | null }[];
  return (
    <>
      <PageHeader title="Complaints and Disputes" description={`${openDisputes ?? 0} open commission dispute(s) are handled under Commission Management.`}
        actions={<Link className="text-sm font-semibold text-emerald-700 underline" href="/admin/commission">Commission disputes →</Link>} />
      <FilterBar values={sp} filters={[
        { name: "status", label: "Status (default: open)", type: "select", options: ["open", "in_review", "resolved", "dismissed"].map((v) => [v, humanize(v)]) },
        { name: "category", label: "Category", type: "select", options: ["safety", "harassment", "payment", "no_show", "vehicle", "conduct", "app", "other"].map((v) => [v, humanize(v)]) },
      ]} />
      {rows.length === 0 ? <EmptyState title="No complaints" /> : (
        <div className="space-y-3">{rows.map((c) => (
          <Card key={c.id}>
            <CardContent className="flex flex-col gap-3 pt-5 md:flex-row md:justify-between">
              <div className="text-sm">
                <div className="flex flex-wrap items-center gap-2"><Badge tone={c.category === "safety" || c.category === "harassment" ? "red" : "slate"}>{humanize(c.category)}</Badge><StatusBadge status={c.status} /><span className="text-xs text-slate-500">{dateTime(c.created_at)}</span></div>
                <p className="mt-2 text-slate-800">{c.description}</p>
                <p className="mt-1 text-xs text-slate-500">From <Link className="underline" href={`/admin/users/${c.reporter.id}`}>{c.reporter.full_name}</Link>
                  {c.against && <> against <Link className="underline" href={`/admin/users/${c.against.id}`}>{c.against.full_name}</Link></>}
                  {c.rides && <> · ride to {c.rides.destination_name} ({dateTime(c.rides.departure_at)})</>}</p>
                {c.resolution && <p className="mt-1 text-xs">Resolution: {c.resolution}</p>}
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {c.status === "open" && <RpcButton size="sm" variant="outline" fn="admin_update_complaint" args={{ p_complaint_id: c.id, p_status: "in_review" }} label="Start review" />}
                {(c.status === "open" || c.status === "in_review") && <>
                  <RpcButton size="sm" fn="admin_update_complaint" args={{ p_complaint_id: c.id, p_status: "resolved" }} reasonArg="p_resolution" reasonLabel="Resolution" label="Resolve" />
                  <RpcButton size="sm" variant="ghost" fn="admin_update_complaint" args={{ p_complaint_id: c.id, p_status: "dismissed" }} reasonArg="p_resolution" reasonLabel="Why dismissed" label="Dismiss" />
                </>}
              </div>
            </CardContent>
          </Card>
        ))}</div>
      )}
    </>
  );
}

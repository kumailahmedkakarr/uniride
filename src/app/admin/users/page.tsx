import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { searchTerm } from "@/lib/storage-user";
import { dateOnly } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { FilterBar } from "@/components/admin/filter-bar";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import type { Profile } from "@/lib/types";

export const metadata = { title: "Users" };

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const supabase = await supabaseServer();
  const { data: campuses } = await supabase.from("campuses").select("id, name").order("name");
  let q = supabase.from("profiles").select("*, campuses(name)").order("created_at", { ascending: false }).limit(200);
  const term = searchTerm(sp.q);
  if (term) q = q.or(`full_name.ilike.*${term}*,email.ilike.*${term}*,phone.ilike.*${term}*,university_id_number.ilike.*${term}*,cnic_masked.ilike.*${term}*`);
  if (sp.category) q = q.eq("user_category", sp.category);
  if (sp.campus) q = q.eq("campus_id", sp.campus);
  if (sp.verification) q = q.eq("verification_status", sp.verification);
  if (sp.status) q = q.eq("account_status", sp.status);
  if (sp.duplicates === "1") q = q.eq("duplicate_flag", true);
  const { data, error } = await q;
  const rows = (data ?? []) as (Profile & { campuses: { name: string } | null })[];

  return (
    <>
      <PageHeader title="Users Management" description="Search by name, CMS / employee ID, masked CNIC, email or phone. Full CNICs are never listed." />
      <FilterBar values={sp} filters={[
        { name: "q", label: "Search" },
        { name: "category", label: "Type", type: "select", options: [["student", "Student"], ["staff", "Staff"]] },
        { name: "campus", label: "Campus", type: "select", options: (campuses ?? []).map((c) => [c.id, c.name]) },
        { name: "verification", label: "Verification", type: "select", options: [["unsubmitted", "Not submitted"], ["pending", "Pending"], ["verified", "Verified"], ["rejected", "Rejected"]] },
        { name: "status", label: "Account", type: "select", options: [["active", "Active"], ["suspended", "Suspended"], ["deactivated", "Deactivated"]] },
        { name: "duplicates", label: "Duplicates", type: "select", options: [["1", "Flagged only"]] },
      ]} />
      {error && <p className="text-sm text-red-600">{error.message}</p>}
      {rows.length === 0 ? <EmptyState title="No users match" /> : (
        <div className="rounded-2xl border border-slate-200 bg-white">
          <Table>
            <THead><tr><TH>Name</TH><TH>ID</TH><TH>CNIC</TH><TH>Campus</TH><TH>Verification</TH><TH>Account</TH><TH>Provider</TH><TH>Joined</TH></tr></THead>
            <TBody>
              {rows.map((u) => (
                <TR key={u.id}>
                  <TD><Link href={`/admin/users/${u.id}`} className="font-medium text-slate-900 hover:underline">{u.full_name}</Link>
                    <div className="text-xs text-slate-500">{u.email}</div>
                    {u.duplicate_flag && <Badge tone="red" className="mt-1">Duplicate identity</Badge>}</TD>
                  <TD><span className="capitalize">{u.user_category}</span><div className="text-xs text-slate-500">{u.university_id_number}</div></TD>
                  <TD className="font-mono text-xs">{u.cnic_masked}</TD>
                  <TD>{u.campuses?.name}</TD>
                  <TD><StatusBadge status={u.verification_status} /></TD>
                  <TD><StatusBadge status={u.account_status} /></TD>
                  <TD><StatusBadge status={u.provider_status} /></TD>
                  <TD className="whitespace-nowrap">{dateOnly(u.created_at)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </>
  );
}

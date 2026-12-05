import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { humanize, dateTime } from "@/lib/format";
import { PageHeader, Alert } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RpcButton } from "@/components/ui/rpc-button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { GrantRole } from "./grant-role";

export const metadata = { title: "Roles" };

export default async function Roles() {
  const s = await requireAdmin();
  const supabase = await supabaseServer();
  const [{ data }, { data: campuses }] = await Promise.all([
    supabase.from("user_roles").select("id, role, campus_id, created_at, profiles!user_roles_user_id_fkey(full_name, email), campuses(name)").in("role", ["super_admin", "campus_admin"]).order("created_at"),
    supabase.from("campuses").select("id, name").order("name"),
  ]);
  const rows = (data ?? []) as unknown as { id: string; role: string; created_at: string; profiles: { full_name: string; email: string }; campuses: { name: string } | null }[];
  return (
    <>
      <PageHeader title="Admin Roles and Permissions" />
      <Card className="mb-4">
        <CardHeader><CardTitle>Permission model</CardTitle></CardHeader>
        <CardContent className="space-y-1 text-sm text-slate-600">
          <p><b>Super admin</b> — all campuses; system settings, fees, commission rules, roles, refunds, audit logs, CNIC reveal (audited).</p>
          <p><b>Campus admin</b> — users, verification, vehicles, payments, dues, complaints and SOS for their own campus only.</p>
          <p>Every permission is enforced inside the database (RLS and security-definer checks), not only in this interface.</p>
        </CardContent>
      </Card>
      {!s.isSuperAdmin ? <Alert tone="info">Only super admins can manage roles.</Alert> : <GrantRole campuses={campuses ?? []} />}
      <div className="mt-4 rounded-2xl border border-slate-200 bg-white">
        <Table><THead><tr><TH>User</TH><TH>Role</TH><TH>Campus</TH><TH>Since</TH><TH /></tr></THead>
          <TBody>{rows.map((r) => (
            <TR key={r.id}><TD>{r.profiles.full_name}<div className="text-xs text-slate-500">{r.profiles.email}</div></TD><TD>{humanize(r.role)}</TD><TD>{r.campuses?.name ?? "All"}</TD><TD>{dateTime(r.created_at)}</TD>
              <TD>{s.isSuperAdmin && <RpcButton size="sm" variant="ghost" fn="admin_revoke_role" args={{ p_role_id: r.id }} label="Revoke" confirm="Revoke this admin role?" />}</TD></TR>
          ))}</TBody></Table>
      </div>
    </>
  );
}

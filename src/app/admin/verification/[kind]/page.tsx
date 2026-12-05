import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { signAsUser } from "@/lib/storage-user";
import { dateTime, humanize } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Card, CardContent } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { RpcButton } from "@/components/ui/rpc-button";

export default async function VerificationQueue({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<{ status?: string }> }) {
  await requireAdmin();
  const { kind } = await params;
  const { status = "pending" } = await searchParams;
  if (kind !== "students" && kind !== "staff") notFound();
  const table = kind === "students" ? "student_verifications" : "staff_verifications";
  const supabase = await supabaseServer();
  const { data } = await supabase.from(table)
    .select("*, profiles!student_verifications_profile_id_fkey(id, full_name, email, phone, university_id_number, cnic_masked, duplicate_flag, campuses(name))".replace(/student_verifications/g, table))
    .eq("status", status).order("created_at").limit(100);
  const rows = (data ?? []) as unknown as (Record<string, string | number | null> & { profiles: { id: string; full_name: string; email: string; phone: string; university_id_number: string; cnic_masked: string; duplicate_flag: boolean; campuses: { name: string } } })[];
  const ids = rows.map((r) => r.profiles.id);
  const { data: docs } = ids.length
    ? await supabase.from("identity_documents").select("profile_id, doc_type, storage_path, status").in("profile_id", ids).neq("doc_type", "driving_licence").order("created_at", { ascending: false })
    : { data: [] };
  const urls = await signAsUser(supabase, "identity-documents", (docs ?? []).map((d) => d.storage_path));

  return (
    <>
      <PageHeader title={kind === "students" ? "Student Verification" : "Staff Verification"}
        description="Compare the uploaded CNIC and university card against the registered details before approving."
        actions={<div className="flex gap-1 text-sm">{["pending", "verified", "rejected"].map((st) => (
          <Link key={st} href={`?status=${st}`} className={`rounded-lg px-3 py-1.5 ${st === status ? "bg-slate-900 text-white" : "bg-white ring-1 ring-slate-200"}`}>{humanize(st)}</Link>
        ))}</div>} />
      {rows.length === 0 ? <EmptyState title={`No ${status} ${kind} verifications`} /> : (
        <div className="space-y-3">
          {rows.map((r) => (
            <Card key={String(r.id)}>
              <CardContent className="grid gap-4 pt-5 md:grid-cols-[1fr_1fr_auto]">
                <div className="text-sm">
                  <Link href={`/admin/users/${r.profiles.id}`} className="font-semibold hover:underline">{r.profiles.full_name}</Link>
                  {r.profiles.duplicate_flag && <Badge tone="red" className="ml-2">Duplicate flag</Badge>}
                  <p className="text-slate-500">{r.profiles.email} · {r.profiles.phone}</p>
                  <p className="mt-2">ID: <b>{String(r.cms_id ?? r.employee_id)}</b> · CNIC <span className="font-mono">{r.profiles.cnic_masked}</span></p>
                  <p>{String(r.department)} · {String(r.program ?? r.designation)}{r.semester ? ` · Semester ${r.semester}` : ""}</p>
                  <p className="text-xs text-slate-500">{r.profiles.campuses?.name} · submitted {dateTime(String(r.created_at))}</p>
                </div>
                <ul className="space-y-1 text-sm">
                  {(docs ?? []).filter((d) => d.profile_id === r.profiles.id).map((d) => (
                    <li key={d.storage_path} className="flex items-center justify-between gap-2">
                      <span>{humanize(d.doc_type)}</span>
                      <span className="flex items-center gap-2"><StatusBadge status={d.status} />{urls[d.storage_path] && <a className="text-emerald-700 underline" href={urls[d.storage_path]} target="_blank" rel="noreferrer">Open</a>}</span>
                    </li>
                  ))}
                </ul>
                {status === "pending" && (
                  <div className="flex flex-col gap-2">
                    <RpcButton fn="admin_review_identity" args={{ p_profile_id: r.profiles.id, p_approve: true }} reasonArg="p_notes" reasonRequired={false} reasonLabel="Notes (optional)" label="Approve" />
                    <RpcButton fn="admin_review_identity" args={{ p_profile_id: r.profiles.id, p_approve: false }} reasonArg="p_notes" label="Reject" variant="destructive" />
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

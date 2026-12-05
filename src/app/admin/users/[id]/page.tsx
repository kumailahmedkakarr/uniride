import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { signAsUser } from "@/lib/storage-user";
import { dateOnly, dateTime, humanize, pkr } from "@/lib/format";
import { PageHeader, KeyValue, Alert } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { RpcButton } from "@/components/ui/rpc-button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { RevealCnic } from "./reveal-cnic";
import type { Profile } from "@/lib/types";

interface Doc { id: string; doc_type: string; bucket: string; storage_path: string; status: string; doc_number_masked: string | null; expires_on: string | null; review_notes: string | null; created_at: string }

export default async function UserDetail({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireAdmin();
  const { id } = await params;
  const supabase = await supabaseServer();
  const { data: profile } = await supabase.from("profiles").select("*, campuses(name)").eq("id", id).maybeSingle();
  if (!profile) notFound();
  const p = profile as Profile & { campuses: { name: string } };
  const [docs, sv, stv, dups, vehicles, rides, comm, audit, roles] = await Promise.all([
    supabase.from("identity_documents").select("*").eq("profile_id", id).order("created_at", { ascending: false }),
    supabase.from("student_verifications").select("*").eq("profile_id", id).order("created_at", { ascending: false }),
    supabase.from("staff_verifications").select("*").eq("profile_id", id).order("created_at", { ascending: false }),
    supabase.rpc("admin_identity_duplicates", { p_profile_id: id }),
    supabase.from("vehicles").select("id, plate_number, make, model, category_code, status").eq("owner_id", id),
    supabase.from("rides").select("id, destination_name, departure_at, status").eq("provider_id", id).order("departure_at", { ascending: false }).limit(10),
    supabase.from("commissions").select("commission_amount, status").eq("provider_id", id),
    s.isSuperAdmin ? supabase.from("audit_logs").select("*").eq("entity_id", id).order("created_at", { ascending: false }).limit(30) : Promise.resolve({ data: [] }),
    supabase.from("user_roles").select("role, campus_id").eq("user_id", id),
  ]);
  const docList = (docs.data ?? []) as Doc[];
  const idUrls = await signAsUser(supabase, "identity-documents", docList.filter((d) => d.bucket === "identity-documents").map((d) => d.storage_path));
  const licUrls = await signAsUser(supabase, "driving-licenses", docList.filter((d) => d.bucket === "driving-licenses").map((d) => d.storage_path));
  const avatar = await signAsUser(supabase, "profile-photos", [p.avatar_path]);
  const outstanding = (comm.data ?? []).filter((c) => c.status === "outstanding" || c.status === "disputed").reduce((a, c) => a + Number(c.commission_amount), 0);
  const pendingLicence = docList.some((d) => d.doc_type === "driving_licence" && d.status === "pending");
  const verif = [...(sv.data ?? []), ...(stv.data ?? [])] as Record<string, string | number | null>[];

  return (
    <>
      <PageHeader title={p.full_name} description={`${humanize(p.user_category)} · ${p.campuses?.name} · joined ${dateOnly(p.created_at)}`}
        actions={<>
          {p.account_status === "active"
            ? <RpcButton fn="admin_set_account_status" args={{ p_profile_id: id, p_status: "suspended" }} reasonArg="p_reason" label="Suspend account" variant="destructive" confirm="Scheduled rides will be cancelled. History and balances are kept." />
            : <RpcButton fn="admin_set_account_status" args={{ p_profile_id: id, p_status: "active" }} reasonArg="p_reason" label="Reactivate account" />}
          {p.provider_status === "suspended_admin"
            ? <RpcButton fn="admin_set_provider_status" args={{ p_profile_id: id, p_suspend: false }} reasonArg="p_reason" label="Restore provider" variant="outline" />
            : p.provider_status !== "inactive" && <RpcButton fn="admin_set_provider_status" args={{ p_profile_id: id, p_suspend: true }} reasonArg="p_reason" label="Suspend provider" variant="warning" />}
        </>} />
      {p.duplicate_flag && <Alert tone="warning" title="Possible duplicate identity" className="mb-4">This account shares a CNIC or university ID hash with another account. Review below before approving.</Alert>}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Identity</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-4">
              {avatar[p.avatar_path ?? ""] && <img src={avatar[p.avatar_path!]} alt="" className="size-20 rounded-xl object-cover" />}
              <KeyValue items={[
                ["Email", p.email], ["Phone", p.phone], ["University ID", p.university_id_number],
                ["CNIC", <span key="c" className="font-mono">{p.cnic_masked}</span>],
                ["Verification", <StatusBadge key="v" status={p.verification_status} />], ["Driving licence", <StatusBadge key="l" status={p.licence_status} />],
                ["Account", <StatusBadge key="a" status={p.account_status} />], ["Provider", <StatusBadge key="pr" status={p.provider_status} />],
                ["Rating", `${Number(p.rating_avg).toFixed(2)} (${p.rating_count})`], ["Outstanding commission", pkr(outstanding)],
                ["Roles", (roles.data ?? []).map((r) => humanize(r.role)).join(", ")], ["Suspension reason", p.suspension_reason],
              ]} />
            </div>
            {s.isSuperAdmin && <RevealCnic profileId={id} />}
            {p.verification_status === "pending" && (
              <div className="flex flex-wrap gap-2 border-t pt-4">
                <RpcButton fn="admin_review_identity" args={{ p_profile_id: id, p_approve: true }} reasonArg="p_notes" reasonRequired={false} reasonLabel="Notes (optional)" label="Approve identity" />
                <RpcButton fn="admin_review_identity" args={{ p_profile_id: id, p_approve: false }} reasonArg="p_notes" label="Reject identity" variant="destructive" />
              </div>
            )}
            {pendingLicence && (
              <div className="flex flex-wrap gap-2 border-t pt-4">
                <RpcButton fn="admin_review_licence" args={{ p_profile_id: id, p_approve: true }} reasonArg="p_notes" reasonRequired={false} reasonLabel="Notes (optional)" label="Approve licence" />
                <RpcButton fn="admin_review_licence" args={{ p_profile_id: id, p_approve: false }} reasonArg="p_notes" label="Reject licence" variant="destructive" />
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Documents</CardTitle></CardHeader>
          <CardContent>
            {docList.length === 0 ? <p className="text-sm text-slate-500">No documents uploaded.</p> : (
              <ul className="space-y-2 text-sm">
                {docList.map((d) => {
                  const url = (d.bucket === "identity-documents" ? idUrls : licUrls)[d.storage_path];
                  return (
                    <li key={d.id} className="flex items-center justify-between gap-2">
                      <span>{humanize(d.doc_type)}{d.doc_number_masked && <span className="ml-1 font-mono text-xs text-slate-500">{d.doc_number_masked}</span>}
                        {d.expires_on && <span className="block text-xs text-slate-500">expires {dateOnly(d.expires_on)}</span>}</span>
                      <span className="flex items-center gap-2"><StatusBadge status={d.status} />{url && <a href={url} target="_blank" rel="noreferrer" className="text-emerald-700 underline">View</a>}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Verification requests</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {verif.length === 0 ? <p className="text-slate-500">None submitted.</p> : verif.map((v) => (
              <div key={String(v.id)} className="rounded-xl bg-slate-50 p-3">
                <div className="flex justify-between"><span>{String(v.department)} · {String(v.program ?? v.designation)}</span><StatusBadge status={String(v.status)} /></div>
                <p className="text-xs text-slate-500">{dateTime(String(v.created_at))}{v.review_notes ? ` · ${v.review_notes}` : ""}</p>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Duplicate identity check</CardTitle></CardHeader>
          <CardContent className="text-sm">
            {(dups.data ?? []).length === 0 ? <p className="text-slate-500">No other account shares this CNIC or university ID.</p> : (
              <ul className="space-y-2">
                {(dups.data as { profile_id: string; full_name: string; email: string; verification_status: string; account_status: string; same_cnic: boolean; same_university_id: boolean }[]).map((d) => (
                  <li key={d.profile_id}><Link className="font-medium hover:underline" href={`/admin/users/${d.profile_id}`}>{d.full_name}</Link> <span className="text-slate-500">{d.email}</span>
                    <div className="mt-1 flex flex-wrap gap-1">{d.same_cnic && <Badge tone="red">Same CNIC</Badge>}{d.same_university_id && <Badge tone="red">Same university ID</Badge>}<StatusBadge status={d.verification_status} /><StatusBadge status={d.account_status} /></div></li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Vehicles & recent rides</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            {(vehicles.data ?? []).map((v) => (
              <Link key={v.id} href={`/admin/vehicles/${v.id}`} className="flex justify-between hover:underline"><span>{v.make} {v.model} · {v.plate_number}</span><StatusBadge status={v.status} /></Link>
            ))}
            {(rides.data ?? []).map((r) => (
              <div key={r.id} className="flex justify-between text-slate-600"><span>→ {r.destination_name} · {dateTime(r.departure_at)}</span><StatusBadge status={r.status} /></div>
            ))}
            {!(vehicles.data ?? []).length && !(rides.data ?? []).length && <p className="text-slate-500">No vehicles or rides.</p>}
          </CardContent>
        </Card>
      </div>
      {s.isSuperAdmin && (
        <Card className="mt-4">
          <CardHeader><CardTitle>Account history</CardTitle></CardHeader>
          <CardContent>
            <Table><THead><tr><TH>When</TH><TH>Action</TH><TH>Details</TH></tr></THead>
              <TBody>{((audit.data ?? []) as { id: number; created_at: string; action: string; details: object }[]).map((a) => (
                <TR key={a.id}><TD className="whitespace-nowrap">{dateTime(a.created_at)}</TD><TD>{humanize(a.action)}</TD><TD className="max-w-md truncate font-mono text-xs">{JSON.stringify(a.details)}</TD></TR>
              ))}</TBody></Table>
          </CardContent>
        </Card>
      )}
    </>
  );
}

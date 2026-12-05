import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { signAsUser } from "@/lib/storage-user";
import { dateTime, humanize, pkr } from "@/lib/format";
import { PageHeader, KeyValue, Alert } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge, TestBadge } from "@/components/ui/badge";
import { RpcButton } from "@/components/ui/rpc-button";

export default async function VehicleDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const supabase = await supabaseServer();
  const { data: v } = await supabase.from("vehicles").select("*, profiles!vehicles_owner_id_fkey(id, full_name, verification_status, licence_status, provider_status)").eq("id", id).maybeSingle();
  if (!v) notFound();
  const [docs, pays, rides] = await Promise.all([
    supabase.from("vehicle_documents").select("*").eq("vehicle_id", id).order("created_at"),
    supabase.from("vehicle_registration_payments").select("*, payments(method, provider, status, is_test, provider_ref, receipt_path, created_at)").eq("vehicle_id", id).order("created_at", { ascending: false }),
    supabase.from("rides").select("id, destination_name, departure_at, status").eq("vehicle_id", id).order("departure_at", { ascending: false }).limit(10),
  ]);
  const docRows = (docs.data ?? []) as { id: string; doc_type: string; bucket: string; storage_path: string; status: string }[];
  const photoUrls = await signAsUser(supabase, "vehicle-photos", docRows.filter((d) => d.bucket === "vehicle-photos").map((d) => d.storage_path));
  const docUrls = await signAsUser(supabase, "vehicle-documents", docRows.filter((d) => d.bucket === "vehicle-documents").map((d) => d.storage_path));
  const paid = (pays.data ?? []).some((p) => p.status === "succeeded");
  const owner = v.profiles as { id: string; full_name: string; verification_status: string; licence_status: string };
  const blockers = [
    !paid && "Registration fee not paid",
    owner.verification_status !== "verified" && "Owner identity not verified",
    owner.licence_status !== "verified" && "Owner driving licence not verified",
  ].filter(Boolean) as string[];

  return (
    <>
      <PageHeader title={`${v.make} ${v.model} · ${v.plate_number}`} description={`${humanize(v.category_code)} · ${humanize(v.ownership_status)}`}
        actions={<>
          {v.status === "under_review" && <>
            <RpcButton fn="admin_review_vehicle" args={{ p_vehicle_id: id, p_approve: true }} label="Approve vehicle" disabled={blockers.length > 0} />
            <RpcButton fn="admin_review_vehicle" args={{ p_vehicle_id: id, p_approve: false }} reasonArg="p_reason" label="Reject" variant="destructive" />
          </>}
          {v.status === "approved" && <RpcButton fn="admin_set_vehicle_suspended" args={{ p_vehicle_id: id, p_suspend: true }} reasonArg="p_reason" label="Suspend vehicle" variant="destructive" confirm="Scheduled rides on this vehicle will be cancelled." />}
          {v.status === "suspended" && <RpcButton fn="admin_set_vehicle_suspended" args={{ p_vehicle_id: id, p_suspend: false }} reasonArg="p_reason" label="Reinstate vehicle" />}
        </>} />
      {v.status === "under_review" && blockers.length > 0 && <Alert tone="warning" title="Cannot approve yet" className="mb-4">{blockers.join(" · ")}</Alert>}
      {v.rejection_reason && <Alert tone="error" title="Last rejection / suspension reason" className="mb-4">{v.rejection_reason}</Alert>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent>
            <KeyValue items={[
              ["Status", <StatusBadge key="s" status={v.status} />], ["Plate", <span key="p" className="font-mono">{v.plate_number}</span>],
              ["Model year", v.model_year], ["Colour", v.color], ["Passenger capacity", v.passenger_capacity],
              ["Declared mileage", v.mileage_kmpl ? `${v.mileage_kmpl} km/L` : "Category default"],
              ["Owner", <Link key="o" className="underline" href={`/admin/users/${owner.id}`}>{owner.full_name}</Link>],
              ["Owner identity", <StatusBadge key="oi" status={owner.verification_status} />], ["Owner licence", <StatusBadge key="ol" status={owner.licence_status} />],
              ["Reviewed", dateTime(v.reviewed_at)],
            ]} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Documents & photographs</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {docRows.filter((d) => d.bucket === "vehicle-photos").map((d) => photoUrls[d.storage_path] && (
                <a key={d.id} href={photoUrls[d.storage_path]} target="_blank" rel="noreferrer"><img src={photoUrls[d.storage_path]} alt="Vehicle" className="aspect-video w-full rounded-xl object-cover" /></a>
              ))}
            </div>
            <ul className="space-y-1 text-sm">
              {docRows.filter((d) => d.bucket === "vehicle-documents").map((d) => (
                <li key={d.id} className="flex justify-between"><span>{humanize(d.doc_type)}</span>{docUrls[d.storage_path] && <a className="text-emerald-700 underline" href={docUrls[d.storage_path]} target="_blank" rel="noreferrer">Open</a>}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Registration payments</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {(pays.data ?? []).length === 0 && <p className="text-slate-500">No payment attempts.</p>}
            {(pays.data ?? []).map((p) => {
              const pm = p.payments as { method: string; provider: string; status: string; is_test: boolean; provider_ref: string | null; created_at: string };
              return (
                <div key={p.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-3">
                  <span>{pkr(p.fee_amount)} · {humanize(pm.method)} ({pm.provider}) {pm.is_test && <TestBadge />}<span className="block text-xs text-slate-500">{dateTime(pm.created_at)} {pm.provider_ref && `· ref ${pm.provider_ref}`}</span></span>
                  <StatusBadge status={p.status} />
                </div>
              );
            })}
            <Link href="/admin/registration-payments" className="text-xs text-emerald-700 underline">Verify manual receipts →</Link>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Ride history</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            {(rides.data ?? []).length === 0 ? <p className="text-slate-500">No rides yet.</p> : (rides.data ?? []).map((r) => (
              <div key={r.id} className="flex justify-between"><span>→ {r.destination_name} · {dateTime(r.departure_at)}</span><StatusBadge status={r.status} /></div>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

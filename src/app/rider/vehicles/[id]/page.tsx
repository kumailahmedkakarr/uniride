import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { humanize, pkr } from "@/lib/format";
import { PageHeader, Alert, KeyValue } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge, TestBadge } from "@/components/ui/badge";
import { VehicleSteps } from "./vehicle-steps";
import type { Vehicle } from "@/lib/types";

const STEPS = ["Details", "Documents", "Registration fee", "Admin review"];

export default async function VehicleDetail({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession();
  const { id } = await params;
  const supabase = await supabaseServer();
  const { data } = await supabase.from("vehicles").select("*").eq("id", id).eq("owner_id", s.userId).maybeSingle();
  if (!data) notFound();
  const v = data as Vehicle;
  const [{ data: docs }, { data: fee }, { data: pays }, { data: methods }] = await Promise.all([
    supabase.from("vehicle_documents").select("doc_type").eq("vehicle_id", id),
    supabase.rpc("current_vehicle_fee", { p_category: v.category_code }),
    supabase.from("vehicle_registration_payments").select("fee_amount, status, created_at, payments(method, is_test, failure_reason)").eq("vehicle_id", id).order("created_at", { ascending: false }),
    supabase.from("admin_settings").select("value").eq("key", "payments.methods").maybeSingle(),
  ]);
  const have = new Set((docs ?? []).map((d) => d.doc_type));
  const docsDone = have.has("vehicle_photo") && have.has("registration_book") && (v.ownership_status === "owned" || have.has("authorization_letter"));
  const latest = (pays ?? [])[0] as unknown as { fee_amount: number; status: string; payments: { method: string; is_test: boolean; failure_reason: string | null } } | undefined;
  const paid = (pays ?? []).some((p) => p.status === "succeeded");
  const step = v.status === "approved" || v.status === "under_review" || v.status === "suspended" ? 3 : !docsDone ? 1 : 2;
  const editable = ["draft", "payment_pending", "rejected"].includes(v.status);

  return (
    <>
      <PageHeader title={`${v.make} ${v.model}`} description={`${v.plate_number} · ${humanize(v.category_code)}`}
        actions={<StatusBadge status={v.status} className="text-sm" />} />
      <ol className="mb-6 grid grid-cols-4 gap-2 text-xs">
        {STEPS.map((label, i) => (
          <li key={label} className={`rounded-xl px-3 py-2 text-center font-medium ${i < step ? "bg-emerald-600 text-white" : i === step ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-300" : "bg-white text-slate-400 ring-1 ring-slate-200"}`}>{i + 1}. {label}</li>
        ))}
      </ol>
      {v.status === "approved" && <Alert tone="success" title="Approved" className="mb-4">This vehicle can be used to offer rides.</Alert>}
      {v.status === "under_review" && <Alert tone="info" title="Under admin review" className="mb-4">The registration fee is paid. An administrator will check your documents and licence.</Alert>}
      {v.status === "rejected" && <Alert tone="error" title="Rejected" className="mb-4">{v.rejection_reason} — fix the documents below, then resubmit.</Alert>}
      {v.status === "suspended" && <Alert tone="error" title="Suspended" className="mb-4">{v.rejection_reason}</Alert>}
      {latest?.status === "pending_verification" && <Alert tone="info" className="mb-4">Your payment receipt is awaiting verification by an administrator.</Alert>}
      {latest?.status === "failed" && <Alert tone="error" className="mb-4">The last payment failed{latest.payments?.failure_reason ? `: ${latest.payments.failure_reason}` : ""}. You can try again.</Alert>}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <VehicleSteps vehicleId={v.id} userId={s.userId} ownership={v.ownership_status} have={[...have]} editable={editable}
          showPayment={docsDone && !paid && (v.status === "draft" || v.status === "payment_pending") && latest?.status !== "pending_verification"}
          fee={Number((fee as { fee_amount: number }[] | null)?.[0]?.fee_amount ?? 0)} methods={(methods?.value as string[]) ?? ["digital"]}
          canResubmit={v.status === "rejected"} />
        <Card>
          <CardHeader><CardTitle>Summary</CardTitle></CardHeader>
          <CardContent>
            <KeyValue items={[["Plate", <span key="p" className="font-mono">{v.plate_number}</span>], ["Year", v.model_year], ["Colour", v.color], ["Seats", v.passenger_capacity],
              ["Mileage", v.mileage_kmpl ? `${v.mileage_kmpl} km/L` : "Standard"], ["Ownership", humanize(v.ownership_status)],
              ["Fee paid", paid ? <span key="f">{pkr(latest?.fee_amount ?? 0)} {latest?.payments?.is_test && <TestBadge />}</span> : "Not yet"]]} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}

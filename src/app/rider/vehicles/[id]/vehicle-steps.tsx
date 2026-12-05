"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { startVehiclePayment } from "@/lib/actions/payments";
import { errorMessage, pkr } from "@/lib/format";
import { FileUpload } from "@/components/forms/file-upload";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { Select } from "@/components/ui/input";

export function VehicleSteps({ vehicleId, userId, ownership, have, editable, showPayment, fee, methods, canResubmit }: {
  vehicleId: string; userId: string; ownership: "owned" | "authorized"; have: string[]; editable: boolean; showPayment: boolean; fee: number; methods: string[]; canResubmit: boolean;
}) {
  const router = useRouter();
  const [done, setDone] = useState(new Set(have));
  const [method, setMethod] = useState(methods.includes("digital") ? "digital" : methods[0]);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();

  const docs: [string, string, "vehicle-photos" | "vehicle-documents"][] = [
    ["vehicle_photo", "Vehicle photograph (plate visible)", "vehicle-photos"],
    ["registration_book", "Registration book / card", "vehicle-documents"],
    ...(ownership === "authorized" ? [["authorization_letter", "Owner's authorisation letter", "vehicle-documents"] as [string, string, "vehicle-documents"]] : []),
  ];

  return (
    <div className="space-y-4">
      {editable && (
        <Card>
          <CardHeader><CardTitle>Documents</CardTitle><CardDescription>Private — visible only to you and verification staff.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            {docs.map(([type, label, bucket]) => (
              <FileUpload key={type} bucket={bucket} userId={userId} prefix={type} label={label} done={done.has(type)}
                accept={bucket === "vehicle-photos" ? "image/jpeg,image/png,image/webp" : undefined}
                onUploaded={async (path) => {
                  const sb = supabaseBrowser();
                  const { error } = await sb.from("vehicle_documents").insert({ vehicle_id: vehicleId, doc_type: type, bucket, storage_path: path });
                  if (error) return errorMessage(error);
                  if (type === "vehicle_photo") await sb.from("vehicles").update({ photo_path: path }).eq("id", vehicleId);
                  setDone((d) => new Set(d).add(type));
                  router.refresh();
                }} />
            ))}
          </CardContent>
        </Card>
      )}

      {showPayment && (
        <Card>
          <CardHeader><CardTitle>Registration fee: {pkr(fee)}</CardTitle><CardDescription>One-time fee for this vehicle. Your vehicle goes to admin review once payment is confirmed.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <Select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Payment method">
              {methods.includes("digital") && <option value="digital">Pay online (Easypaisa / JazzCash — test mode during pilot)</option>}
              {methods.includes("bank_transfer") && <option value="bank_transfer">Bank transfer — upload receipt</option>}
              {methods.includes("cash") && <option value="cash">Cash at URS office — upload office receipt</option>}
            </Select>
            {method !== "digital" && <FileUpload bucket="payment-receipts" userId={userId} prefix="receipt" label="Payment receipt" done={Boolean(receipt)} onUploaded={(p) => { setReceipt(p); }} />}
            {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
            <Button size="lg" className="w-full" disabled={pending || (method !== "digital" && !receipt)} onClick={() => start(async () => {
              const r = await startVehiclePayment(vehicleId, method as "digital", receipt ?? undefined);
              if (r.error) return setMsg({ tone: "error", text: r.error });
              if (r.redirectUrl) return void (window.location.href = r.redirectUrl);
              setMsg({ tone: "success", text: r.message ?? "Submitted" });
              router.refresh();
            })}>{method === "digital" ? `Pay ${pkr(fee)}` : "Submit receipt for verification"}</Button>
          </CardContent>
        </Card>
      )}

      {canResubmit && (
        <Button size="lg" disabled={pending} onClick={() => start(async () => {
          const { error } = await supabaseBrowser().rpc("resubmit_vehicle", { p_vehicle_id: vehicleId });
          setMsg(error ? { tone: "error", text: errorMessage(error) } : { tone: "success", text: "Resubmitted for review" });
          router.refresh();
        })}>Resubmit for review</Button>
      )}
    </div>
  );
}

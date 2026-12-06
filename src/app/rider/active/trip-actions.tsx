"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BellRing } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage, pkr } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { RpcButton } from "@/components/ui/rpc-button";

/** OTP-gated pickup and drop-off plus one-tap arrival ring ping for the passenger. */
export function TripActions({
  tripId,
  rideId,
  me,
  passengerId,
  status,
  paymentMethod,
  paymentStatus,
  amount,
  name,
}: {
  tripId: string;
  rideId?: string;
  me?: string;
  passengerId?: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string | null;
  amount: number;
  name: string;
}) {
  const router = useRouter();
  const [otp, setOtp] = useState("");
  const [cash, setCash] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const isCash = paymentMethod === "cash";

  const call = (fn: "verify_pickup" | "complete_trip") => start(async () => {
    const args = fn === "verify_pickup" ? { p_trip_id: tripId, p_otp: otp } : { p_trip_id: tripId, p_otp: otp, p_cash_collected: isCash && cash };
    const { data, error } = await supabaseBrowser().rpc(fn, args);
    if (error) return setMsg({ ok: false, text: errorMessage(error) });
    if (data === false) return setMsg({ ok: false, text: "Incorrect code. Ask the passenger to read the code shown in their app." });
    setOtp(""); setMsg({ ok: true, text: fn === "verify_pickup" ? `${name} picked up` : "Trip completed" });
    router.refresh();
  });

  const notifyArrived = () => start(async () => {
    if (!rideId || !me || !passengerId) return;
    const { error } = await supabaseBrowser().from("ride_messages").insert({
      ride_id: rideId,
      sender_id: me,
      recipient_id: passengerId,
      body: "I have arrived and am waiting at your pickup point.",
    });
    if (error) return setMsg({ ok: false, text: errorMessage(error) });
    setMsg({ ok: true, text: `Arrival ring sent to ${name}` });
  });

  if (status === "confirmed" || status === "picked_up") {
    const stage = status === "confirmed" ? "start" : "end";
    return (
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-slate-900">
            {stage === "start" ? `Ask ${name} for their pickup (start) code` : `Ask ${name} for their drop-off (end) code`}
          </p>
          {stage === "start" && rideId && me && passengerId && (
            <Button type="button" size="sm" variant="brand" disabled={pending} onClick={notifyArrived}>
              <BellRing className="size-3.5" />
              Arrived &amp; Waiting (Ring)
            </Button>
          )}
        </div>
        <div className="flex gap-2">
          <Input inputMode="numeric" pattern="[0-9]*" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} placeholder="4-digit code" className="max-w-40 font-mono tracking-widest" aria-label="Trip code" />
          <Button disabled={pending || otp.length < 4 || (stage === "end" && isCash && !cash)} onClick={() => call(stage === "start" ? "verify_pickup" : "complete_trip")}>{stage === "start" ? "Confirm pickup" : "Complete trip"}</Button>
        </div>
        {stage === "end" && isCash && (
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-emerald-600" checked={cash} onChange={(e) => setCash(e.target.checked)} />I received {pkr(amount, { decimals: true })} in cash from {name}</label>
        )}
        {stage === "start" && <RpcButton fn="mark_no_show" args={{ p_trip_id: tripId }} label="Passenger did not show up" variant="ghost" size="sm" confirm={`Mark ${name} as a no-show? This is recorded on their account.`} />}
        {msg && <p className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`} role="status">{msg.text}</p>}
      </div>
    );
  }
  if (status === "completed" && !isCash && paymentStatus !== "succeeded" && paymentStatus !== "initiated") {
    // Digital booking that the passenger settled in cash instead.
    return <RpcButton fn="mark_trip_paid_cash" args={{ p_trip_id: tripId }} label={`Passenger paid ${pkr(amount, { decimals: true })} in cash instead`} variant="outline" size="sm" confirm="Confirm you received the contribution in cash? Platform commission will be added to your dues." />;
  }
  return null;
}

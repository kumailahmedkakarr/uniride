"use client";
import { useState, useTransition } from "react";
import { startRidePayment } from "@/lib/actions/payments";
import { pkr } from "@/lib/format";
import { Button } from "@/components/ui/button";

export function PayButton({ tripId, rideId, amount }: { tripId: string; rideId: string; amount: number }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-1">
      <Button className="w-full" disabled={pending} onClick={() => start(async () => {
        const r = await startRidePayment(tripId, rideId);
        if (r.error) return setError(r.error);
        if (r.redirectUrl) window.location.href = r.redirectUrl;
      })}>Pay {pkr(amount, { decimals: true })} online</Button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { completeSandboxPayment } from "./actions";
import { Button } from "@/components/ui/button";

export function SandboxActions({ paymentId, back }: { paymentId: string; back: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const go = (outcome: "succeeded" | "failed") => start(async () => {
    const r = await completeSandboxPayment(paymentId, outcome);
    if (r.error) return setError(r.error);
    router.replace(back);
    router.refresh();
  });
  return (
    <div className="mt-6 grid gap-2">
      <Button size="lg" className="bg-violet-600 hover:bg-violet-700" disabled={pending} onClick={() => go("succeeded")}>Approve test payment</Button>
      <Button variant="outline" disabled={pending} onClick={() => go("failed")}>Decline test payment</Button>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
    </div>
  );
}

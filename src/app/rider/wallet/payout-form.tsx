"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/format";
import { Field, Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function PayoutForm({ balance }: { balance: number }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      start(async () => {
        const { error } = await supabaseBrowser().rpc("request_payout", { p_amount: Number(fd.get("amount")), p_destination: String(fd.get("destination")) });
        if (error) return setError(errorMessage(error));
        router.refresh();
      });
    }}>
      <Field label="Amount (Rs.)" htmlFor="amount"><Input id="amount" name="amount" type="number" min={100} max={Math.floor(balance)} step="1" required disabled={balance < 100} /></Field>
      <Field label="Send to" htmlFor="destination" hint="e.g. Easypaisa 03XX-XXXXXXX or IBAN"><Input id="destination" name="destination" minLength={5} maxLength={120} required /></Field>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button disabled={pending || balance < 100}>Request payout</Button>
    </form>
  );
}

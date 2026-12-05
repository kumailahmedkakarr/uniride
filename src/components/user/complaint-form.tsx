"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { complaintSchema } from "@/lib/validation/schemas";
import { errorMessage, humanize } from "@/lib/format";
import { Field, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function ComplaintForm({ userId, rides, againstUserId, defaultRideId }: { userId: string; rides: { id: string; label: string }[]; againstUserId?: string; defaultRideId?: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const parsed = complaintSchema.safeParse(Object.fromEntries(new FormData(form)));
      if (!parsed.success) return setMsg(parsed.error.issues[0].message);
      start(async () => {
        const { error } = await supabaseBrowser().from("complaints").insert({
          reporter_id: userId, category: parsed.data.category, description: parsed.data.description,
          ride_id: parsed.data.rideId || null, against_user_id: againstUserId ?? null,
        });
        setMsg(error ? errorMessage(error) : "Submitted. The URS team will review it.");
        if (!error) form.reset();
        router.refresh();
      });
    }}>
      <Field label="Category" htmlFor="category"><Select id="category" name="category">{["safety", "harassment", "payment", "no_show", "vehicle", "conduct", "app", "other"].map((c) => <option key={c} value={c}>{humanize(c)}</option>)}</Select></Field>
      {rides.length > 0 && <Field label="Related ride (optional)" htmlFor="rideId"><Select id="rideId" name="rideId" defaultValue={defaultRideId ?? ""}><option value="">None</option>{rides.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</Select></Field>}
      <Field label="What happened?" htmlFor="description"><Textarea id="description" name="description" required minLength={10} maxLength={2000} /></Field>
      <div className="flex items-center gap-3"><Button disabled={pending}>Submit</Button>{msg && <span className="text-sm text-slate-600">{msg}</span>}</div>
    </form>
  );
}

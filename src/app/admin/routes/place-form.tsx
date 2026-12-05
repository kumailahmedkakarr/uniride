"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/format";
import { placeSchema } from "@/lib/validation/schemas";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function PlaceForm({ campuses, isSuperAdmin }: { campuses: { id: string; name: string }[]; isSuperAdmin: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="flex flex-wrap gap-2 border-t pt-3" onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const parsed = placeSchema.safeParse({ name: fd.get("name"), lat: Number(fd.get("lat")), lng: Number(fd.get("lng")) });
      if (!parsed.success) return setMsg(parsed.error.issues[0].message);
      const form = e.currentTarget;
      start(async () => {
        const { error } = await supabaseBrowser().from("places").insert({ ...parsed.data, campus_id: fd.get("campus") || null });
        setMsg(error ? errorMessage(error) : "Added");
        if (!error) form.reset();
        router.refresh();
      });
    }}>
      <Input name="name" placeholder="Place name" className="w-48" required />
      <Input name="lat" placeholder="Latitude" className="w-28" inputMode="decimal" required />
      <Input name="lng" placeholder="Longitude" className="w-28" inputMode="decimal" required />
      <Select name="campus" className="w-40" defaultValue={isSuperAdmin ? "" : campuses[0]?.id}>{isSuperAdmin && <option value="">All campuses</option>}{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
      <Button size="sm" disabled={pending}>Add place</Button>
      {msg && <span className="self-center text-xs text-slate-600">{msg}</span>}
    </form>
  );
}

export function PlaceToggle({ id, active }: { id: string; active: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => { await supabaseBrowser().from("places").update({ is_active: !active }).eq("id", id); router.refresh(); })}>
      {active ? "Deactivate" : "Activate"}
    </Button>
  );
}

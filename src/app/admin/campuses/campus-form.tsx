"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/format";
import { Field, Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { Campus } from "@/lib/types";

const schema = z.object({
  university_name: z.string().trim().min(2).max(80),
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,20}$/, "2–20 letters, digits, - or _"),
  city: z.string().trim().min(2).max(60),
  address: z.string().trim().max(200).optional(),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  is_active: z.boolean(),
});

export function CampusForm({ campus, disabled }: { campus?: Campus; disabled?: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const parsed = schema.safeParse({ ...Object.fromEntries(fd), is_active: fd.get("is_active") === "on" });
      if (!parsed.success) return setMsg(parsed.error.issues[0].path.join(".") + ": " + parsed.error.issues[0].message);
      start(async () => {
        const sb = supabaseBrowser();
        const { error } = campus ? await sb.from("campuses").update(parsed.data).eq("id", campus.id) : await sb.from("campuses").insert(parsed.data);
        setMsg(error ? errorMessage(error) : "Saved");
        router.refresh();
      });
    }}>
      <Field label="University" htmlFor="u"><Input id="u" name="university_name" defaultValue={campus?.university_name ?? "BUITEMS"} disabled={disabled} /></Field>
      <Field label="Campus name" htmlFor="n"><Input id="n" name="name" defaultValue={campus?.name} disabled={disabled} /></Field>
      <Field label="Code" htmlFor="c"><Input id="c" name="code" defaultValue={campus?.code} disabled={disabled} /></Field>
      <Field label="City" htmlFor="ci"><Input id="ci" name="city" defaultValue={campus?.city ?? "Quetta"} disabled={disabled} /></Field>
      <Field label="Address" htmlFor="a" className="sm:col-span-2"><Input id="a" name="address" defaultValue={campus?.address ?? ""} disabled={disabled} /></Field>
      <Field label="Latitude" htmlFor="lat"><Input id="lat" name="lat" defaultValue={campus?.lat ?? ""} inputMode="decimal" disabled={disabled} /></Field>
      <Field label="Longitude" htmlFor="lng"><Input id="lng" name="lng" defaultValue={campus?.lng ?? ""} inputMode="decimal" disabled={disabled} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked={campus?.is_active ?? true} disabled={disabled} />Active</label>
      {!disabled && <div className="flex items-center gap-2 sm:col-span-2"><Button size="sm" disabled={pending}>{campus ? "Save changes" : "Add campus"}</Button>{msg && <span className="text-sm text-slate-600">{msg}</span>}</div>}
    </form>
  );
}

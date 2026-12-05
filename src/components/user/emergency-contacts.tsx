"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { emergencyContactSchema } from "@/lib/validation/schemas";
import { errorMessage } from "@/lib/format";
import { normalizePhone } from "@/lib/security/mask";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function EmergencyContacts({ userId, contacts, max }: { userId: string; contacts: { id: string; name: string; phone: string; relationship: string }[]; max: number }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader><CardTitle>Saved contacts ({contacts.length}/{max})</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {contacts.length === 0 && <p className="text-sm text-slate-500">Add at least one person to alert in an emergency.</p>}
          {contacts.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-sm">
              <span><b>{c.name}</b> · {c.relationship}<span className="block text-slate-500">{c.phone}</span></span>
              <Button size="sm" variant="ghost" onClick={async () => { await supabaseBrowser().from("emergency_contacts").delete().eq("id", c.id); router.refresh(); }}>Remove</Button>
            </div>
          ))}
        </CardContent>
      </Card>
      {contacts.length < max && (
        <Card>
          <CardHeader><CardTitle>Add contact</CardTitle></CardHeader>
          <CardContent>
            <form className="space-y-3" onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const parsed = emergencyContactSchema.safeParse(Object.fromEntries(new FormData(form)));
              if (!parsed.success) return setMsg(parsed.error.issues[0].message);
              start(async () => {
                const { error } = await supabaseBrowser().from("emergency_contacts").insert({ profile_id: userId, ...parsed.data, phone: normalizePhone(parsed.data.phone) });
                setMsg(error ? errorMessage(error) : null);
                if (!error) form.reset();
                router.refresh();
              });
            }}>
              <Field label="Name" htmlFor="name"><Input id="name" name="name" required /></Field>
              <Field label="Mobile number" htmlFor="phone"><Input id="phone" name="phone" type="tel" placeholder="03001234567" required /></Field>
              <Field label="Relationship" htmlFor="relationship"><Input id="relationship" name="relationship" placeholder="Father, sister, friend…" required /></Field>
              {msg && <p className="text-sm text-red-600">{msg}</p>}
              <Button disabled={pending}>Add contact</Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

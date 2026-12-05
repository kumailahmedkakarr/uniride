"use client";
import { useState, useTransition } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function Broadcast({ campuses, isSuperAdmin }: { campuses: { id: string; name: string }[]; isSuperAdmin: boolean }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Card className="mb-6">
      <CardHeader><CardTitle>Send an announcement</CardTitle></CardHeader>
      <CardContent>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const form = e.currentTarget;
          start(async () => {
            const { data, error } = await supabaseBrowser().rpc("admin_broadcast", {
              p_campus_id: fd.get("campus") || null, p_audience: fd.get("audience"), p_title: fd.get("title"), p_body: fd.get("body"),
            });
            setMsg(error ? errorMessage(error) : `Sent to ${data} user(s).`);
            if (!error) form.reset();
          });
        }}>
          <Field label="Campus" htmlFor="campus"><Select id="campus" name="campus" defaultValue={isSuperAdmin ? "" : campuses[0]?.id}>
            {isSuperAdmin && <option value="">All campuses</option>}{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Audience" htmlFor="audience"><Select id="audience" name="audience"><option value="all">Everyone</option><option value="providers">Ride providers</option><option value="passengers">Passengers only</option></Select></Field>
          <Field label="Title" htmlFor="title" className="sm:col-span-2"><Input id="title" name="title" required minLength={3} maxLength={120} /></Field>
          <Field label="Message" htmlFor="body" className="sm:col-span-2"><Textarea id="body" name="body" required minLength={5} maxLength={1000} /></Field>
          <div className="flex items-center gap-3 sm:col-span-2"><Button disabled={pending}>Send announcement</Button>{msg && <span className="text-sm text-slate-600">{msg}</span>}</div>
        </form>
      </CardContent>
    </Card>
  );
}

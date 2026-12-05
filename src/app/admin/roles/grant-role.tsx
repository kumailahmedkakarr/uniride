"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function GrantRole({ campuses }: { campuses: { id: string; name: string }[] }) {
  const router = useRouter();
  const [role, setRole] = useState("campus_admin");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader><CardTitle>Grant an admin role</CardTitle></CardHeader>
      <CardContent>
        <form className="flex flex-wrap gap-2" onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const email = String(fd.get("email")).trim().toLowerCase();
          start(async () => {
            const sb = supabaseBrowser();
            const { data: user } = await sb.from("profiles").select("id, verification_status").eq("email", email).maybeSingle();
            if (!user) return setMsg("No user with that email");
            if (user.verification_status !== "verified") return setMsg("Only verified users can become admins");
            const { error } = await sb.rpc("admin_grant_role", { p_user: user.id, p_role: role, p_campus: role === "campus_admin" ? fd.get("campus") : null });
            setMsg(error ? errorMessage(error) : "Role granted");
            router.refresh();
          });
        }}>
          <Input name="email" type="email" placeholder="user@buitems.edu.pk" className="w-64" required />
          <Select value={role} onChange={(e) => setRole(e.target.value)} className="w-44" aria-label="Role"><option value="campus_admin">Campus admin</option><option value="super_admin">Super admin</option></Select>
          {role === "campus_admin" && <Select name="campus" className="w-44" aria-label="Campus">{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}
          <Button disabled={pending}>Grant</Button>
          {msg && <span className="self-center text-sm text-slate-600">{msg}</span>}
        </form>
      </CardContent>
    </Card>
  );
}

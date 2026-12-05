import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { PageHeader, Alert } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CampusForm } from "./campus-form";
import type { Campus } from "@/lib/types";

export const metadata = { title: "Campuses" };

export default async function Campuses() {
  const s = await requireAdmin();
  const supabase = await supabaseServer();
  const { data } = await supabase.from("campuses").select("*").order("university_name").order("name");
  return (
    <>
      <PageHeader title="Campuses Management" description="Add universities and campuses without code changes. Coordinates drive campus filters and route matching." />
      <Alert tone="warning" className="mb-4">Seeded BUITEMS coordinates are approximate — confirm each campus location on a map before the pilot.</Alert>
      <div className="grid gap-4 lg:grid-cols-2">
        {((data ?? []) as Campus[]).map((c) => (
          <Card key={c.id}><CardHeader><CardTitle>{c.university_name} — {c.name}</CardTitle></CardHeader>
            <CardContent><CampusForm campus={c} disabled={!s.isSuperAdmin} /></CardContent></Card>
        ))}
        {s.isSuperAdmin && <Card><CardHeader><CardTitle>Add campus</CardTitle></CardHeader><CardContent><CampusForm /></CardContent></Card>}
      </div>
    </>
  );
}

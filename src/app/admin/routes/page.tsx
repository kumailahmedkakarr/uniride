import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { pkr } from "@/lib/format";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RpcButton } from "@/components/ui/rpc-button";
import { PlaceForm, PlaceToggle } from "./place-form";

export const metadata = { title: "Routes & places" };

export default async function RoutesAdmin() {
  const s = await requireAdmin();
  const supabase = await supabaseServer();
  const [{ data: places }, { data: campuses }, { data: popular }] = await Promise.all([
    supabase.from("places").select("*, campuses(name)").order("name"),
    supabase.from("campuses").select("id, name").order("name"),
    supabase.rpc("popular_destinations", { p_campus_id: null, p_limit: 15 }),
  ]);
  const allowed = (campuses ?? []).filter((c) => s.isSuperAdmin || s.adminCampusIds.includes(c.id));
  return (
    <>
      <PageHeader title="Route Management" description="Pickup points and destinations offered as presets when users offer or search for rides." />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Places ({(places ?? []).length})</CardTitle><CardDescription>Verify coordinates on a map before publishing a place.</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {(places ?? []).map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-sm">
                <span><b>{p.name}</b> · {(p.campuses as { name: string } | null)?.name ?? "All campuses"} · <span className="font-mono text-xs">{p.lat.toFixed(5)}, {p.lng.toFixed(5)}</span></span>
                <PlaceToggle id={p.id} active={p.is_active} />
              </div>
            ))}
            <PlaceForm campuses={allowed} isSuperAdmin={s.isSuperAdmin} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Most requested destinations</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            {((popular ?? []) as { destination_name: string; rides: number; avg_contribution: number }[]).map((p) => (
              <div key={p.destination_name} className="flex justify-between"><span className="truncate">{p.destination_name}</span><span className="text-slate-500">{p.rides} · {pkr(p.avg_contribution)}</span></div>
            ))}
            {s.isSuperAdmin && <div className="pt-3"><RpcButton size="sm" variant="outline" fn="run_maintenance" args={{}} label="Run matching & maintenance now" successMessage="Done" /></div>}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

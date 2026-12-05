import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { RpcButton } from "@/components/ui/rpc-button";
import { LiveRefresh } from "@/components/shell/live-refresh";

export const metadata = { title: "Emergency monitoring" };

export default async function Emergency({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  await requireAdmin();
  const { all } = await searchParams;
  const supabase = await supabaseServer();
  let q = supabase.from("sos_alerts").select("*, profiles!sos_alerts_raised_by_fkey(id, full_name, phone), rides(id, origin_name, destination_name, provider_id, status)").order("created_at", { ascending: false }).limit(100);
  if (!all) q = q.neq("status", "resolved");
  const { data } = await q;
  const rows = (data ?? []) as unknown as { id: string; status: string; lat: number | null; lng: number | null; message: string | null; created_at: string; profiles: { id: string; full_name: string; phone: string }; rides: { id: string; origin_name: string; destination_name: string; status: string } | null }[];
  const rideIds = rows.map((r) => r.rides?.id).filter(Boolean) as string[];
  const { data: locs } = rideIds.length ? await supabase.from("ride_locations").select("ride_id, lat, lng, recorded_at").in("ride_id", rideIds).order("recorded_at", { ascending: false }).limit(200) : { data: [] };
  const latest = new Map<string, { lat: number; lng: number; recorded_at: string }>();
  (locs ?? []).forEach((l) => { if (!latest.has(l.ride_id)) latest.set(l.ride_id, l); });

  return (
    <>
      <LiveRefresh table="sos_alerts" />
      <PageHeader title="Emergency Monitoring" description="Live: new SOS alerts appear automatically. Call the user first; escalate to Police 15 / Rescue 1122 when needed."
        actions={<Link className="text-sm font-semibold underline" href={all ? "?" : "?all=1"}>{all ? "Show active only" : "Show all incl. resolved"}</Link>} />
      {rows.length === 0 ? <EmptyState title="No active emergencies" /> : (
        <div className="space-y-3">{rows.map((a) => {
          const loc = a.rides ? latest.get(a.rides.id) : undefined;
          const lat = a.lat ?? loc?.lat; const lng = a.lng ?? loc?.lng;
          return (
            <Card key={a.id} className={a.status === "active" ? "border-red-300 ring-2 ring-red-200" : ""}>
              <CardContent className="flex flex-col gap-3 pt-5 md:flex-row md:justify-between">
                <div className="text-sm">
                  <div className="flex items-center gap-2"><StatusBadge status={a.status} /><span className="text-xs text-slate-500">{dateTime(a.created_at)}</span></div>
                  <p className="mt-2 font-semibold"><Link className="hover:underline" href={`/admin/users/${a.profiles.id}`}>{a.profiles.full_name}</Link> · <a className="text-emerald-700 underline" href={`tel:${a.profiles.phone}`}>{a.profiles.phone}</a></p>
                  {a.message && <p className="mt-1">“{a.message}”</p>}
                  {a.rides && <p className="mt-1 text-slate-600">Ride {a.rides.origin_name} → {a.rides.destination_name} (<StatusBadge status={a.rides.status} />)</p>}
                  {lat != null && lng != null ? (
                    <a className="mt-1 inline-block text-emerald-700 underline" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`}>
                      Open location ({lat.toFixed(5)}, {lng.toFixed(5)}){loc && !a.lat ? ` · last GPS ${dateTime(loc.recorded_at)}` : ""}
                    </a>
                  ) : <p className="mt-1 text-xs text-slate-500">No location shared.</p>}
                </div>
                <div className="flex shrink-0 gap-2">
                  {a.status === "active" && <RpcButton fn="admin_update_sos" args={{ p_sos_id: a.id, p_status: "acknowledged" }} label="Acknowledge" variant="warning" />}
                  {a.status !== "resolved" && <RpcButton fn="admin_update_sos" args={{ p_sos_id: a.id, p_status: "resolved" }} label="Mark resolved" confirm="Confirm the user is safe?" />}
                </div>
              </CardContent>
            </Card>
          );
        })}</div>
      )}
    </>
  );
}

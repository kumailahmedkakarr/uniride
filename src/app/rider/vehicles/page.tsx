import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { signAsUser } from "@/lib/storage-user";
import { humanize } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Vehicle } from "@/lib/types";

export const metadata = { title: "My vehicles" };

export default async function MyVehicles() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const { data } = await supabase.from("vehicles").select("*").eq("owner_id", s.userId).order("created_at", { ascending: false });
  const rows = (data ?? []) as Vehicle[];
  const { data: docs } = rows.length ? await supabase.from("vehicle_documents").select("vehicle_id, storage_path").eq("doc_type", "vehicle_photo").in("vehicle_id", rows.map((v) => v.id)) : { data: [] };
  const photoByVehicle = new Map((docs ?? []).map((d) => [d.vehicle_id, d.storage_path]));
  const urls = await signAsUser(supabase, "vehicle-photos", [...photoByVehicle.values()]);
  return (
    <>
      <PageHeader title="My Vehicles" actions={<Button asChild><Link href="/rider/vehicles/new">Register a vehicle</Link></Button>} />
      {rows.length === 0 ? <EmptyState title="No vehicles yet" description="Register your bike or car to start offering rides." /> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((v) => {
            const url = urls[photoByVehicle.get(v.id) ?? ""];
            return (
              <Link key={v.id} href={`/rider/vehicles/${v.id}`}>
                <Card className="overflow-hidden transition-shadow hover:shadow-md">
                  {url ? <img src={url} alt="" className="aspect-video w-full object-cover" /> : <div className="aspect-video bg-slate-100" />}
                  <CardContent className="pt-4">
                    <div className="flex items-start justify-between gap-2"><p className="font-semibold">{v.make} {v.model}</p><StatusBadge status={v.status} /></div>
                    <p className="font-mono text-sm">{v.plate_number}</p>
                    <p className="text-xs text-slate-500">{humanize(v.category_code)} · {v.color} · {v.passenger_capacity} seat(s)</p>
                    {v.rejection_reason && <p className="mt-2 text-xs text-red-600">{v.rejection_reason}</p>}
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}

import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { PageHeader, EmptyState, Alert } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { DriverConsole } from "./driver-console";

export const metadata = { title: "Go online" };

export default async function GoOnline() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [{ data: vehicles }, { data: avail }, { data: busy }, { data: enabled }] = await Promise.all([
    supabase.from("vehicles").select("id, make, model, plate_number, category_code, passenger_capacity").eq("owner_id", s.userId).eq("status", "approved"),
    supabase.from("driver_availability").select("vehicle_id, is_online, updated_at").eq("provider_id", s.userId).maybeSingle(),
    supabase.from("rides").select("id").eq("provider_id", s.userId).eq("status", "in_progress").limit(1).maybeSingle(),
    supabase.from("admin_settings").select("value").eq("key", "instant.enabled").maybeSingle(),
  ]);
  return (
    <>
      <PageHeader title="Go Online" description="Receive on-demand ride requests from verified passengers near you. Keep this screen open while online — your location is used only to match nearby requests." />
      {enabled?.value === false ? <Alert tone="warning">On-demand rides are currently turned off by the administrators.</Alert> :
        s.profile.provider_status !== "active" ? <Alert tone="error">Your provider account is not active ({s.profile.provider_status.replace("_", " ")}). <Link className="underline" href="/rider">See dashboard</Link></Alert> :
        (vehicles ?? []).length === 0 ? <EmptyState title="No approved vehicle" action={<Button asChild size="sm"><Link href="/rider/vehicles">My vehicles</Link></Button>} /> : (
          <DriverConsole vehicles={vehicles ?? []} initialOnline={Boolean(avail?.is_online)} initialVehicle={avail?.vehicle_id ?? null} busyRideId={busy?.id ?? null} />
        )}
    </>
  );
}

import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { passengerPresets } from "@/lib/data/passenger";
import { PageHeader, Alert } from "@/components/ui/misc";
import { RideNow } from "./ride-now";

export const metadata = { title: "Ride now" };

export default async function RequestRide() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [presets, { data: settings }, { data: live }] = await Promise.all([
    passengerPresets(s.userId),
    supabase.from("admin_settings").select("key, value").in("key", ["instant.enabled", "payments.methods", "payments.mode", "instant.request_timeout_minutes"]),
    supabase.from("instant_requests").select("id, status, pickup_name, dropoff_name, seats, quoted_contribution, expires_at, ride_id")
      .eq("passenger_id", s.userId).eq("status", "searching").gt("expires_at", new Date().toISOString()).maybeSingle(),
  ]);
  const set = Object.fromEntries((settings ?? []).map((x) => [x.key, x.value]));
  return (
    <>
      <PageHeader title="Ride Now" description="Request a ride right away. Verified riders nearby see your request and the first to accept picks you up. You only share the petrol cost." />
      {set["instant.enabled"] === false ? <Alert tone="warning">On-demand rides are currently turned off by the administrators.</Alert> :
        s.profile.verification_status !== "verified" ? <Alert tone="warning" title="Verification required">Only verified students and staff can request rides.</Alert> : (
        <RideNow presets={presets} initial={live ?? null} timeoutMin={Number(set["instant.request_timeout_minutes"] ?? 5)}
          methods={((set["payments.methods"] as string[]) ?? ["cash"]).filter((m) => m === "cash" || m === "digital")} testMode={set["payments.mode"] !== "live"} />
      )}
    </>
  );
}

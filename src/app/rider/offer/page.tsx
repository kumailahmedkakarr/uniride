import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { presetPlaces } from "@/lib/data/places";
import { PageHeader, EmptyState, Alert } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { OfferForm } from "./offer-form";

export const metadata = { title: "Offer a ride" };

export default async function OfferRide() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [{ data: vehicles }, places, { data: maxDays }] = await Promise.all([
    supabase.from("vehicles").select("id, make, model, plate_number, category_code, passenger_capacity").eq("owner_id", s.userId).eq("status", "approved"),
    presetPlaces(),
    supabase.from("admin_settings").select("value").eq("key", "booking.max_days_ahead").maybeSingle(),
  ]);
  const blocked = s.profile.provider_status !== "active" ? s.profile.provider_status : null;
  return (
    <>
      <PageHeader title="Offer a Ride" description="Share seats on a journey you are already making. Contributions cover petrol only — you set no price." />
      {blocked && <Alert tone="error" className="mb-4" title="Publishing unavailable">
        {blocked === "suspended_dues" ? <>Overdue commission must be settled or disputed first. <Link className="underline" href="/rider/commission">Go to commission</Link></> :
         blocked === "suspended_admin" ? "Your provider privileges are suspended by an administrator." :
         "Your provider account becomes active once you have a verified identity, a verified driving licence and an approved vehicle."}
      </Alert>}
      {(vehicles ?? []).length === 0 ? (
        <EmptyState title="No approved vehicle" description="A vehicle must be registered, paid for and approved before you can offer rides." action={<Button asChild size="sm"><Link href="/rider/vehicles">My vehicles</Link></Button>} />
      ) : (
        <OfferForm vehicles={vehicles ?? []} presets={places.presets} campuses={places.campuses} maxDays={Number(maxDays?.value ?? 14)} defaultCampus={s.profile.campus_id} />
      )}
    </>
  );
}

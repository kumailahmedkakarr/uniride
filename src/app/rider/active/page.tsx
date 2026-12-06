import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, humanize, pkr } from "@/lib/format";
import { PageHeader, EmptyState, Alert } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RpcButton } from "@/components/ui/rpc-button";
import { LiveRefresh } from "@/components/shell/live-refresh";
import { GpsSharer } from "@/components/ride/gps-sharer";
import { LiveTracker } from "@/components/ride/live-tracker";
import { SosButton } from "@/components/safety/sos-button";
import { TripActions } from "./trip-actions";
import type { ProviderRequest } from "../rides/[id]/page";
import type { Ride } from "@/lib/types";

export const metadata = { title: "Active ride" };

export default async function ActiveRide() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const { data: windowSetting } = await supabase.from("admin_settings").select("value").eq("key", "ride.start_window_minutes").maybeSingle();
  const windowMin = Number(windowSetting?.value ?? 60);
  const { data: rides } = await supabase.from("rides").select("*").eq("provider_id", s.userId).in("status", ["in_progress", "scheduled"])
    .order("status", { ascending: true }).order("departure_at").limit(5);
  const list = (rides ?? []) as Ride[];
  const ride = list.find((r) => r.status === "in_progress") ?? list.find((r) => new Date(r.departure_at).getTime() - Date.now() < windowMin * 60_000) ?? null;

  if (!ride) {
    const next = list[0];
    return (
      <>
        <PageHeader title="Active Ride" />
        <EmptyState title="No ride in progress" description={next ? `Your next ride (${next.origin_name} → ${next.destination_name}) departs ${dateTime(next.departure_at)}. You can start it up to ${windowMin} minutes before departure.` : "Rides you start will appear here with live trip controls."}
          action={next ? <Button asChild size="sm" variant="outline"><Link href={`/rider/rides/${next.id}`}>View ride</Link></Button> : undefined} />
      </>
    );
  }
  const { data: reqs } = await supabase.rpc("get_ride_requests_for_provider", { p_ride_id: ride.id });
  const trips = ((reqs ?? []) as ProviderRequest[]).filter((r) => r.trip_id && r.status === "accepted");
  const inProgress = ride.status === "in_progress";
  const open = trips.filter((t) => t.trip_status === "confirmed" || t.trip_status === "picked_up").length;

  return (
    <>
      <LiveRefresh table="ride_passengers" filter={`ride_id=eq.${ride.id}`} />
      <PageHeader title={`${ride.origin_name} → ${ride.destination_name}`} description={`Departure ${dateTime(ride.departure_at)} · pickup at ${ride.pickup_point_name}`}
        actions={<><StatusBadge status={ride.status} className="text-sm" /><SosButton rideId={ride.id} /></>} />
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          {!inProgress ? (
            <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5">
              <div><p className="font-semibold">Ready to go?</p><p className="text-sm text-slate-500">{trips.length} confirmed passenger(s). Starting the ride closes it to new bookings and begins sharing your location with confirmed passengers.</p></div>
              <RpcButton fn="start_ride" args={{ p_ride_id: ride.id }} label="Start ride" size="lg" confirm="Start this ride now?" />
            </CardContent></Card>
          ) : (
            <GpsSharer rideId={ride.id} userId={s.userId} active={inProgress} autoStart={Boolean(ride.is_instant)} />
          )}
          <Card>
            <CardHeader><CardTitle>Passengers</CardTitle></CardHeader>
            <CardContent>
              {trips.length === 0 ? <p className="text-sm text-slate-500">No confirmed passengers.</p> : (
                <ul className="divide-y">{trips.map((t) => (
                  <li key={t.trip_id} className="space-y-2 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm">
                        <p className="font-semibold">{t.passenger_name} · {t.seats} seat(s)</p>
                        <p className="text-slate-500">{t.pickup_name} → {t.dropoff_name}</p>
                        <p>{pkr(t.quoted_contribution, { decimals: true })} · {humanize(t.payment_method)} {t.passenger_phone && <a className="ml-2 text-emerald-700 underline" href={`tel:${t.passenger_phone}`}>Call</a>}</p>
                      </div>
                      <div className="flex gap-2">{t.trip_status && <StatusBadge status={t.trip_status} />}{t.trip_payment_status && <StatusBadge status={t.trip_payment_status} />}</div>
                    </div>
                    {inProgress && ride.is_instant && t.trip_status === "confirmed" && <RpcButton fn="cancel_instant_trip" args={{ p_ride_id: ride.id }} reasonArg="p_reason" reasonLabel="Reason (shared with the passenger)" label="Cancel this trip" variant="ghost" size="sm" />}
                    {inProgress && <TripActions tripId={t.trip_id!} rideId={ride.id} me={s.userId} passengerId={t.passenger_id} status={t.trip_status!} paymentMethod={t.payment_method} paymentStatus={t.trip_payment_status} amount={t.quoted_contribution} name={t.passenger_name} />}
                  </li>))}
                </ul>
              )}
            </CardContent>
          </Card>
          {inProgress && (
            open > 0 ? <Alert tone="info">Complete or mark no-show for every passenger before finishing the ride.</Alert> :
              <RpcButton fn="complete_ride" args={{ p_ride_id: ride.id }} label="Finish ride" size="lg" className="w-full" confirm="Finish this ride? Location sharing stops." />
          )}
        </div>
        <LiveTracker
          rideId={ride.id}
          origin={{ lat: ride.origin_lat, lng: ride.origin_lng, name: ride.origin_name }}
          pickup={{ lat: ride.pickup_lat ?? ride.origin_lat, lng: ride.pickup_lng ?? ride.origin_lng, name: ride.pickup_point_name }}
          destination={{ lat: ride.destination_lat, lng: ride.destination_lng, name: ride.destination_name }}
          routeGeometry={ride.route_geometry}
          estimatedDurationMin={ride.estimated_duration_minutes}
          distanceKm={ride.distance_km}
          status={ride.status}
        />
      </div>
    </>
  );
}

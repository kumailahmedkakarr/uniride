import Link from "next/link";
import { notFound } from "next/navigation";
import { BellRing, Bike, Car, PhoneCall } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { signAsUser } from "@/lib/storage-user";
import { dateTime, humanize, pkr } from "@/lib/format";
import { PageHeader, KeyValue, Alert } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { StatusBadge, TestBadge } from "@/components/ui/badge";
import { RpcButton } from "@/components/ui/rpc-button";
import { LiveRefresh } from "@/components/shell/live-refresh";
import { LiveTracker } from "@/components/ride/live-tracker";
import { RideMessages } from "@/components/ride/ride-messages";
import { SosButton } from "@/components/safety/sos-button";
import { BlockUserButton } from "@/components/user/profile-forms";
import { RateTrip } from "@/components/user/rate-trip";
import { MapView } from "@/components/maps";
import { BookingForm } from "./booking-form";
import { PayButton } from "./pay-button";
import type { Ride } from "@/lib/types";

type Detail = {
  ride: Ride; stops: { seq: number; name: string; lat: number; lng: number }[];
  provider: { id: string; full_name: string; user_category: string; verified: boolean; rating_avg: number; rating_count: number; avatar_path: string | null; phone: string | null };
  vehicle: { category: string; make: string; model: string; color: string; model_year: number; plate: string; photo_path: string | null };
  my_request: { id: string; status: string; seats: number; quoted_contribution: number; quoted_commission: number; payment_method: string; pickup_name: string; dropoff_name: string } | null;
  my_trip: { id: string; status: string; contribution_amount: number; payment_method: string; seats: number; start_otp: string | null; end_otp: string | null; payment_status: string | null; rated: boolean } | null;
  is_provider: boolean;
};

export default async function RideDetail({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("get_ride_detail", { p_ride_id: id });
  if (error || !data) notFound();
  const d = data as Detail;
  const { ride, provider, vehicle, my_request: req, my_trip: trip } = d;
  const [urls, { data: settings }, { data: testPay }] = await Promise.all([
    Promise.all([signAsUser(supabase, "profile-photos", provider.avatar_path ? [provider.avatar_path] : []), signAsUser(supabase, "vehicle-photos", vehicle.photo_path ? [vehicle.photo_path] : [])]),
    supabase.from("admin_settings").select("key, value").in("key", ["booking.max_seats_per_request", "payments.methods", "payments.mode"]),
    trip ? supabase.from("payments").select("is_test").eq("ride_passenger_id", trip.id).eq("status", "succeeded").maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const avatar = urls[0][provider.avatar_path ?? ""];
  const vphoto = urls[1][vehicle.photo_path ?? ""];
  const set = Object.fromEntries((settings ?? []).map((x) => [x.key, x.value]));
  const liveReq = req && (req.status === "pending" || req.status === "accepted") ? req : null;
  const participant = Boolean(trip && trip.status !== "cancelled");
  const points = [{ name: ride.pickup_point_name, lat: ride.pickup_lat ?? ride.origin_lat, lng: ride.pickup_lng ?? ride.origin_lng }, ...d.stops, { name: ride.destination_name, lat: ride.destination_lat, lng: ride.destination_lng }];

  return (
    <>
      <LiveRefresh table="ride_requests" filter={`passenger_id=eq.${s.userId}`} />
      <PageHeader title={`${ride.origin_name} → ${ride.destination_name}`} description={`${dateTime(ride.departure_at)} · pickup at ${ride.pickup_point_name}`}
        actions={<><StatusBadge status={ride.status} className="text-sm" />{participant && <SosButton rideId={ride.id} />}</>} />
      {d.is_provider && <Alert tone="info" className="mb-4">This is your own ride.</Alert>}
      {req?.status === "rejected" && <Alert tone="warning" className="mb-4">The ride provider declined your request.</Alert>}
      {req?.status === "cancelled_by_provider" && <Alert tone="error" className="mb-4">The ride provider cancelled this ride{ride.cancel_reason ? `: ${ride.cancel_reason}` : ""}.</Alert>}
      {req?.status === "expired" && <Alert tone="warning" className="mb-4">Your request expired without a response.</Alert>}

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          {ride.is_instant && trip?.status === "confirmed" && ride.status === "in_progress" && (
            <Alert tone="success" title="Your rider is on the way">Track them on the map below. Share your pickup code only when you meet.</Alert>
          )}
          {trip && (trip.status === "confirmed" || trip.status === "picked_up") && (
            <Card className="border-emerald-300 ring-2 ring-emerald-200">
              <CardHeader><CardTitle>Your trip codes</CardTitle><CardDescription>Share each code with the rider only at that moment. Never share them by message.</CardDescription></CardHeader>
              <CardContent className="grid grid-cols-2 gap-3">
                <Otp label="Pickup code" value={trip.start_otp} used={trip.status !== "confirmed"} />
                <Otp label="Drop-off code" value={trip.end_otp} used={false} dim={trip.status === "confirmed"} />
              </CardContent>
            </Card>
          )}
          {(ride.status === "in_progress" && participant) ? (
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
          ) : (
            <Card className="overflow-hidden p-2">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-2 pt-1 text-xs">
                <span className="rounded-md bg-[#F5F7FB] px-2 py-0.5 font-semibold text-[#0B1F46]">
                  Maximum ride distance: 30 KM
                </span>
                <span className="font-medium text-slate-600">
                  {ride.distance_km} km{ride.estimated_duration_minutes ? ` · ~${ride.estimated_duration_minutes} min` : ""}
                </span>
              </div>
              <MapView
                height={288}
                path={ride.route_geometry && ride.route_geometry.length > 1 ? ride.route_geometry : undefined}
                markers={points.map((p, i) => ({
                  ...p,
                  label: p.name,
                  kind: i === 0 ? "pickup" : i === points.length - 1 ? "dropoff" : "point",
                  color: i === 0 ? "#059669" : i === points.length - 1 ? "#dc2626" : "#d97706",
                }))}
                showLocate
              />
            </Card>
          )}
          {trip && (
            <Card>
              <CardHeader><CardTitle>Your trip</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <KeyValue items={[["Status", <StatusBadge key="s" status={trip.status} />], ["Seats", trip.seats], ["Contribution", pkr(trip.contribution_amount, { decimals: true })],
                  ["Payment", <span key="p">{humanize(trip.payment_method)} · {trip.payment_status ? <StatusBadge status={trip.payment_status} /> : "not yet paid"} {testPay?.is_test && <TestBadge />}</span>]]} />
                {trip.status === "completed" && trip.payment_method === "digital" && trip.payment_status !== "succeeded" && <PayButton tripId={trip.id} rideId={ride.id} amount={trip.contribution_amount} />}
                {trip.status === "completed" && !trip.rated && <RateTrip tripId={trip.id} label={`Rate ${provider.full_name}`} askSafety />}
              </CardContent>
            </Card>
          )}
          {participant && ride.status !== "cancelled" && <RideMessages rideId={ride.id} me={s.userId} other={provider.id} otherName={provider.full_name} />}
          {!liveReq && !trip && !d.is_provider && ride.status === "scheduled" && ride.seats_available > 0 && (
            <BookingForm ride={{ id: ride.id, seats_available: ride.seats_available }} points={points} maxSeats={Number(set["booking.max_seats_per_request"] ?? 2)}
              methods={((set["payments.methods"] as string[]) ?? ["cash"]).filter((m) => m === "cash" || m === "digital")} verified={s.profile.verification_status === "verified"} testMode={set["payments.mode"] !== "live"} />
          )}
          {liveReq && !trip && (
            <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5">
              <div className="text-sm"><p className="font-semibold">Request {liveReq.status === "pending" ? "sent — waiting for the rider" : "accepted"}</p>
                <p className="text-slate-500">{liveReq.seats} seat(s) · {liveReq.pickup_name} → {liveReq.dropoff_name} · {pkr(liveReq.quoted_contribution, { decimals: true })} ({humanize(liveReq.payment_method)})</p></div>
              <RpcButton fn="cancel_booking" args={{ p_request_id: liveReq.id }} reasonArg="p_reason" reasonRequired={false} reasonLabel="Reason (optional)" label="Cancel request" variant="outline" size="sm" />
            </CardContent></Card>
          )}
          {trip?.status === "confirmed" && ride.is_instant && ride.status === "in_progress" && (
            <RpcButton fn="cancel_instant_trip" args={{ p_ride_id: ride.id }} reasonArg="p_reason" reasonLabel="Reason for cancelling" label="Cancel ride" variant="outline" className="w-full" />
          )}
          {trip?.status === "confirmed" && req && ride.status === "scheduled" && !ride.is_instant && (
            <RpcButton fn="cancel_booking" args={{ p_request_id: req.id }} reasonArg="p_reason" reasonLabel="Reason for cancelling" label="Cancel my booking" variant="outline" className="w-full" />
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                {vehicle.category === "bike" ? <Bike className="size-4 text-emerald-600" /> : <Car className="size-4 text-emerald-600" />}
                {vehicle.category === "bike" ? "Rider & Bike Details" : "Rider & Car Details"}
              </CardTitle>
              <Link href="/passenger/notifications" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline">
                <BellRing className="size-3.5" />
                Ring settings
              </Link>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-3">
                {avatar ? <img src={avatar} alt="" className="size-14 rounded-full object-cover" /> : <div className="size-14 rounded-full bg-slate-200" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{provider.full_name}</p>
                  <p className="text-sm text-slate-500">{provider.verified ? `✓ Verified ${humanize(provider.user_category)}` : "Not verified"} · ★ {Number(provider.rating_avg).toFixed(1)} ({provider.rating_count})</p>
                </div>
              </div>
              {provider.phone && (
                <a
                  href={`tel:${provider.phone}`}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
                >
                  <PhoneCall className="size-4" />
                  Call rider · {provider.phone}
                </a>
              )}
              {vphoto && <img src={vphoto} alt="Vehicle" className="aspect-video w-full rounded-xl object-cover" />}
              <KeyValue items={[
                [vehicle.category === "bike" ? "Bike" : "Car", `${vehicle.make} ${vehicle.model} (${vehicle.model_year})`],
                ["Colour", vehicle.color],
                ["Plate", <span key="pl" className="font-mono font-semibold">{vehicle.plate}</span>],
                ...(vehicle.category === "bike" ? [["Helmet", ride.helmet_available ? "Provided for passenger" : "Bring your own"] as [string, React.ReactNode]] : []),
                ...(provider.phone ? [["Contact", provider.phone] as [string, React.ReactNode]] : []),
              ]} />
              {!participant && <p className="text-xs text-slate-500">The full plate number and phone are shown once your booking is confirmed.</p>}
              {!d.is_provider && <div className="flex gap-2"><BlockUserButton userId={s.userId} targetId={provider.id} name={provider.full_name} /></div>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>How the contribution is calculated</CardTitle></CardHeader>
            <CardContent>
              <KeyValue items={[["Route distance", `${ride.distance_km} km (${ride.distance_source})`], ...(ride.estimated_duration_minutes ? [["Estimated travel time", `~${ride.estimated_duration_minutes} min`] as [string, React.ReactNode]] : []), ["Fuel efficiency", `${ride.mileage_kmpl} km/L`], ["Petrol price", `${pkr(ride.fuel_price_pkr)}/L`],
                ["Total petrol cost", pkr(ride.total_fuel_cost, { decimals: true })], ["Shared by", `rider + ${ride.seats_total} seat(s)`], ["Per seat (full route)", pkr(ride.per_seat_contribution, { decimals: true })],
                ["Stops", d.stops.length ? d.stops.map((x) => x.name).join(" → ") : "None"], ["Notes", ride.notes ?? "—"]]} />
              <p className="mt-2 text-xs text-slate-500">This is cost-sharing for petrol, not a taxi fare. Shorter segments pay proportionally less (minimum 25%).</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

function Otp({ label, value, used, dim }: { label: string; value: string | null; used: boolean; dim?: boolean }) {
  return (
    <div className={`rounded-xl p-3 text-center ${used ? "bg-slate-100 text-slate-400" : dim ? "bg-slate-50" : "bg-emerald-50"}`}>
      <p className="text-xs font-medium uppercase tracking-wide">{label}</p>
      <p className="font-mono text-3xl font-bold tracking-[0.3em]">{used ? "✓" : value ?? "—"}</p>
      {used && <p className="text-xs">Used</p>}
    </div>
  );
}

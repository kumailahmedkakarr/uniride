import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { signAsUser } from "@/lib/storage-user";
import { dateTime, humanize, pkr } from "@/lib/format";
import { PageHeader, KeyValue, EmptyState, Alert } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RpcButton } from "@/components/ui/rpc-button";
import { LiveRefresh } from "@/components/shell/live-refresh";
import { RideMessages } from "@/components/ride/ride-messages";
import { BlockUserButton } from "@/components/user/profile-forms";
import { RateTrip } from "@/components/user/rate-trip";
import { EditRide } from "./edit-ride";
import type { Ride } from "@/lib/types";

export type ProviderRequest = {
  request_id: string; status: string; seats: number; pickup_name: string; dropoff_name: string; segment_km: number | null;
  quoted_contribution: number; quoted_commission: number; payment_method: string; message: string | null; created_at: string;
  passenger_id: string; passenger_name: string; passenger_category: string; passenger_verified: boolean; passenger_rating: number;
  passenger_rating_count: number; passenger_avatar_path: string | null; passenger_phone: string | null;
  trip_id: string | null; trip_status: string | null; trip_payment_status: string | null;
};

export default async function RideManage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requireSession();
  const { id } = await params;
  const supabase = await supabaseServer();
  const { data } = await supabase.from("rides").select("*").eq("id", id).eq("provider_id", s.userId).maybeSingle();
  if (!data) notFound();
  const ride = data as Ride;
  const [{ data: reqs }, { data: stops }, { data: rated }] = await Promise.all([
    supabase.rpc("get_ride_requests_for_provider", { p_ride_id: id }),
    supabase.from("ride_stops").select("seq, name").eq("ride_id", id).order("seq"),
    supabase.from("ratings").select("ride_passenger_id").eq("rater_id", s.userId),
  ]);
  const requests = (reqs ?? []) as ProviderRequest[];
  const avatars = await signAsUser(supabase, "profile-photos", requests.map((r) => r.passenger_avatar_path).filter(Boolean) as string[]);
  const ratedSet = new Set((rated ?? []).map((r) => r.ride_passenger_id));
  const pending = requests.filter((r) => r.status === "pending");
  const accepted = requests.filter((r) => r.status === "accepted");
  const others = requests.filter((r) => !["pending", "accepted"].includes(r.status));

  return (
    <>
      <LiveRefresh table="ride_requests" filter={`ride_id=eq.${id}`} />
      <PageHeader title={`${ride.origin_name} → ${ride.destination_name}`} description={dateTime(ride.departure_at)}
        actions={<>
          <StatusBadge status={ride.status} className="text-sm" />
          {(ride.status === "scheduled" || ride.status === "in_progress") && <Button asChild variant="dark"><Link href="/rider/active">Trip controls</Link></Button>}
        </>} />
      {ride.status === "cancelled" && <Alert tone="error" className="mb-4">Cancelled: {ride.cancel_reason}</Alert>}

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Booking requests ({pending.length} pending)</CardTitle></CardHeader>
            <CardContent>
              {pending.length === 0 ? <p className="text-sm text-slate-500">No pending requests.</p> : (
                <ul className="divide-y">{pending.map((r) => (
                  <li key={r.request_id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <Passenger r={r} avatar={avatars[r.passenger_avatar_path ?? ""]} />
                    <div className="flex gap-2">
                      <RpcButton fn="respond_booking" args={{ p_request_id: r.request_id, p_accept: true }} label="Accept" size="sm" successMessage="Accepted" />
                      <RpcButton fn="respond_booking" args={{ p_request_id: r.request_id, p_accept: false }} reasonArg="p_note" reasonLabel="Reason (shared with the passenger)" reasonRequired={false} label="Reject" size="sm" variant="outline" />
                    </div>
                  </li>))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Confirmed passengers ({accepted.length})</CardTitle></CardHeader>
            <CardContent>
              {accepted.length === 0 ? <EmptyState title="No confirmed passengers yet" /> : (
                <ul className="divide-y">{accepted.map((r) => (
                  <li key={r.request_id} className="space-y-3 py-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <Passenger r={r} avatar={avatars[r.passenger_avatar_path ?? ""]} showPhone />
                      <div className="flex flex-wrap items-center gap-2">
                        {r.trip_status && <StatusBadge status={r.trip_status} />}
                        {r.trip_payment_status && <StatusBadge status={r.trip_payment_status} />}
                        <BlockUserButton userId={s.userId} targetId={r.passenger_id} name={r.passenger_name} />
                      </div>
                    </div>
                    {r.trip_id && r.trip_status === "completed" && !ratedSet.has(r.trip_id) && <RateTrip tripId={r.trip_id} label={`Rate ${r.passenger_name}`} askSafety={false} />}
                    {ride.status !== "cancelled" && <RideMessages rideId={ride.id} me={s.userId} other={r.passenger_id} otherName={r.passenger_name} />}
                  </li>))}
                </ul>
              )}
            </CardContent>
          </Card>

          {others.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Other requests</CardTitle></CardHeader>
              <CardContent><ul className="divide-y text-sm">{others.map((r) => (
                <li key={r.request_id} className="flex items-center justify-between py-2"><span>{r.passenger_name} · {r.seats} seat(s)</span><StatusBadge status={r.status} /></li>))}</ul>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Ride details</CardTitle></CardHeader>
            <CardContent>
              <KeyValue items={[
                ["Pickup point", ride.pickup_point_name],
                ["Stops", (stops ?? []).length ? (stops ?? []).map((x) => x.name).join(" → ") : "None"],
                ["Seats", `${ride.seats_total - ride.seats_available} booked / ${ride.seats_total}`],
                ["Distance", `${ride.distance_km} km (${ride.distance_source})`],
                ["Petrol", `${pkr(ride.fuel_price_pkr)}/L · ${ride.mileage_kmpl} km/L`],
                ["Total petrol cost", pkr(ride.total_fuel_cost, { decimals: true })],
                ["Per passenger", pkr(ride.per_seat_contribution, { decimals: true })],
                ["Commission rate", `${ride.commission_rate}%`],
                ["Helmet", ride.helmet_available ? "Provided" : "—"],
                ["Notes", ride.notes ?? "—"],
              ]} />
            </CardContent>
          </Card>
          {ride.status === "scheduled" && (
            <Card>
              <CardHeader><CardTitle>Manage</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <EditRide ride={{ id: ride.id, departure_at: ride.departure_at, pickup_point_name: ride.pickup_point_name, notes: ride.notes, seats_total: ride.seats_total }} hasBookings={accepted.length > 0} />
                <RpcButton fn="cancel_ride" args={{ p_ride_id: ride.id }} reasonArg="p_reason" reasonLabel="Reason for cancelling (sent to passengers)" label="Cancel ride" variant="destructive" className="w-full" />
                {accepted.length > 0 && <p className="text-xs text-slate-500">Cancelling notifies all confirmed passengers. Late cancellations are recorded.</p>}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function Passenger({ r, avatar, showPhone }: { r: ProviderRequest; avatar?: string; showPhone?: boolean }) {
  return (
    <div className="flex min-w-0 gap-3">
      {avatar ? <img src={avatar} alt="" className="size-11 rounded-full object-cover" /> : <div className="size-11 rounded-full bg-slate-200" />}
      <div className="min-w-0 text-sm">
        <p className="font-semibold">{r.passenger_name} {r.passenger_verified && <span className="text-xs font-medium text-emerald-700">✓ Verified {humanize(r.passenger_category)}</span>}</p>
        <p className="text-slate-500">★ {Number(r.passenger_rating).toFixed(1)} ({r.passenger_rating_count}) · {r.seats} seat(s) · {humanize(r.payment_method)}</p>
        <p>{r.pickup_name} → {r.dropoff_name}{r.segment_km ? ` · ${r.segment_km} km` : ""}</p>
        <p>Contribution {pkr(r.quoted_contribution, { decimals: true })} <span className="text-slate-500">(commission {pkr(r.quoted_commission, { decimals: true })})</span></p>
        {r.message && <p className="mt-1 rounded-lg bg-slate-50 px-2 py-1 italic">“{r.message}”</p>}
        {showPhone && r.passenger_phone && <a className="text-emerald-700 underline" href={`tel:${r.passenger_phone}`}>{r.passenger_phone}</a>}
      </div>
    </div>
  );
}

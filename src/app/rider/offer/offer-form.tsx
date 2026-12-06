"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Clock, Loader2, Navigation, Plus, X } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage, karachiLocalToIso, pkr } from "@/lib/format";
import { RIDER_DISTANCE_LIMIT_ERROR } from "@/lib/maps/quetta";
import { LocationPicker } from "@/components/maps/location-picker";
import { MapView, type MapMarker } from "@/components/maps";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import type { NamedPlace } from "@/lib/types";

type Vehicle = { id: string; make: string; model: string; plate_number: string; category_code: string; passenger_capacity: number };
type Estimate = {
  distance_km: number;
  max_distance_km?: number;
  mileage_kmpl: number;
  petrol_price_pkr: number;
  commission_rate: number;
  total_fuel_cost: number;
  per_seat_contribution: number;
  commission_per_seat: number;
  net_per_seat: number;
};
type RouteState = {
  distanceKm: number | null;
  durationMin: number | null;
  source: string;
  geometry: [number, number][] | null;
  maxDistanceKm: number;
  withinLimit: boolean;
  limitMessage: string | null;
};

export function OfferForm({
  vehicles,
  presets,
  campuses,
  maxDays,
  defaultCampus,
}: {
  vehicles: Vehicle[];
  presets: NamedPlace[];
  campuses: { id: string; name: string; university_name: string }[];
  maxDays: number;
  defaultCampus: string | null;
}) {
  const router = useRouter();
  const [vehicleId, setVehicleId] = useState(vehicles[0].id);
  const vehicle = vehicles.find((v) => v.id === vehicleId)!;
  const [origin, setOrigin] = useState<NamedPlace | null>(null);
  const [destination, setDestination] = useState<NamedPlace | null>(null);
  const [pickup, setPickup] = useState<NamedPlace | null>(null);
  const [stops, setStops] = useState<NamedPlace[]>([]);
  const [addingStop, setAddingStop] = useState(false);
  const [seats, setSeats] = useState(1);
  const [route, setRoute] = useState<RouteState | null>(null);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [estimateError, setEstimateError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (seats > vehicle.passenger_capacity) setSeats(vehicle.passenger_capacity);
  }, [vehicle, seats]);

  // Driving route calculation via server proxy + strict 30 KM validation + contribution estimate.
  useEffect(() => {
    if (!origin || !destination) {
      setEstimate(null);
      setRoute(null);
      setEstimateError(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/route", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          points: [origin, ...stops, destination].map(({ lat, lng }) => ({ lat, lng })),
          role: "provider",
          context: "publish",
        }),
      });
      const r: RouteState = res.ok
        ? ((await res.json()) as RouteState)
        : {
            distanceKm: null,
            durationMin: null,
            source: "estimated",
            geometry: null,
            maxDistanceKm: 30,
            withinLimit: true,
            limitMessage: null,
          };
      if (cancelled) return;
      setRoute(r);

      if (!r.withinLimit) {
        setEstimate(null);
        setEstimateError(r.limitMessage ?? RIDER_DISTANCE_LIMIT_ERROR);
        return;
      }

      const { data, error: rpcErr } = await supabaseBrowser().rpc("estimate_contribution", {
        p_vehicle_id: vehicleId,
        p_seats: seats,
        olat: origin.lat,
        olng: origin.lng,
        dlat: destination.lat,
        dlng: destination.lng,
        p_distance_km: r.distanceKm,
      });
      if (cancelled) return;
      setEstimateError(rpcErr ? errorMessage(rpcErr) : null);
      setEstimate(rpcErr ? null : (data as Estimate));
    })();
    return () => {
      cancelled = true;
    };
  }, [origin, destination, stops, seats, vehicleId]);

  const now = new Date();
  const toLocal = (d: Date) => new Date(d.getTime() + 5 * 3600_000).toISOString().slice(0, 16);
  const min = toLocal(new Date(now.getTime() + 15 * 60_000));
  const max = toLocal(new Date(now.getTime() + maxDays * 86400_000));

  const mapMarkers: MapMarker[] = [];
  if (pickup ?? origin) {
    const p0 = pickup ?? origin!;
    mapMarkers.push({ lat: p0.lat, lng: p0.lng, label: `Pickup: ${p0.name}`, kind: "pickup" });
  }
  stops.forEach((s, i) => mapMarkers.push({ lat: s.lat, lng: s.lng, label: `Stop ${i + 1}: ${s.name}`, color: "#E5AA24" }));
  if (destination) mapMarkers.push({ lat: destination.lat, lng: destination.lng, label: `Destination: ${destination.name}`, kind: "dropoff" });

  const limitBlocked = Boolean(route && !route.withinLimit);

  return (
    <form
      className="grid gap-4 lg:grid-cols-[1fr_360px]"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        if (!origin || !destination) return setError("Choose where the ride starts and ends.");
        if (limitBlocked) return setError(route?.limitMessage ?? RIDER_DISTANCE_LIMIT_ERROR);
        const pick = pickup ?? origin;
        setError(null);
        start(async () => {
          // Server-side authoritative verification & audit logging before publishing
          const vRes = await fetch("/api/rides/validate", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              points: [origin, ...stops, destination].map(({ lat, lng }) => ({ lat, lng })),
              role: "provider",
              actionType: "publish",
              claimedDistanceKm: route?.distanceKm ?? null,
            }),
          });
          const vJson = (await vRes.json().catch(() => null)) as (RouteState & { error?: string; allowed?: boolean }) | null;
          if (!vRes.ok || !vJson?.allowed) {
            setError(vJson?.error ?? RIDER_DISTANCE_LIMIT_ERROR);
            return;
          }

          const src = vJson.source === "mapbox" || vJson.source === "osrm" ? vJson.source : "estimated";
          const { data, error: pubErr } = await supabaseBrowser().rpc("publish_ride", {
            p_vehicle_id: vehicleId,
            p_origin_name: origin.name,
            p_origin_lat: origin.lat,
            p_origin_lng: origin.lng,
            p_destination_name: destination.name,
            p_destination_lat: destination.lat,
            p_destination_lng: destination.lng,
            p_pickup_name: String(fd.get("pickup_name") || pick.name),
            p_pickup_lat: pick.lat,
            p_pickup_lng: pick.lng,
            p_departure_at: karachiLocalToIso(String(fd.get("departure"))),
            p_seats: seats,
            p_distance_km: vJson.distanceKm,
            p_distance_source: src,
            p_notes: String(fd.get("notes") || "") || null,
            p_stops: stops,
            p_helmet_available: fd.get("helmet") === "on",
            p_campus_id: String(fd.get("campus_id") || "") || null,
            p_route_geometry: vJson.geometry ?? null,
            p_estimated_duration_minutes: vJson.durationMin ?? null,
          });
          if (pubErr) return setError(errorMessage(pubErr));
          router.push(`/rider/rides/${data}`);
        });
      }}
    >
      <div className="space-y-4">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Quetta Route &amp; Distance Check</CardTitle>
              <CardDescription>Driving route distance is checked against the university service limit.</CardDescription>
            </div>
            <span className="rounded-lg border border-[#0B1F46]/15 bg-[#F5F7FB] px-2.5 py-1 text-xs font-semibold text-[#0B1F46]">
              Maximum ride distance: {route?.maxDistanceKm ?? 30} KM
            </span>
          </CardHeader>
          <CardContent className="space-y-4">
            <LocationPicker label="Starting from" value={origin} onChange={setOrigin} presets={presets} color="#059669" />
            {stops.map((s, i) => (
              <div key={i} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
                <span>
                  Stop {i + 1}: {s.name}
                </span>
                <button type="button" aria-label="Remove stop" onClick={() => setStops(stops.filter((_, j) => j !== i))}>
                  <X className="size-4" />
                </button>
              </div>
            ))}
            {addingStop ? (
              <LocationPicker
                label={`Intermediate stop ${stops.length + 1}`}
                value={null}
                presets={presets}
                color="#E5AA24"
                onChange={(p) => {
                  if (p) setStops([...stops, p]);
                  setAddingStop(false);
                }}
              />
            ) : (
              stops.length < 5 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setAddingStop(true)}>
                  <Plus />
                  Add intermediate stop
                </Button>
              )
            )}
            <LocationPicker label="Going to" value={destination} onChange={setDestination} presets={presets} color="#0B1F46" />

            {origin && destination && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-[#F5F7FB] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-[#0B1F46]">
                    <Navigation className="size-3.5 text-[#E5AA24]" />
                    {route?.distanceKm != null ? `${route.distanceKm} km driving route (${route.source})` : "Calculating route…"}
                  </span>
                  {route?.durationMin != null && (
                    <span className="flex items-center gap-1 font-medium text-slate-600">
                      <Clock className="size-3.5" />~{route.durationMin} min travel time
                    </span>
                  )}
                </div>
                <MapView height={220} markers={mapMarkers} path={route?.geometry ?? undefined} dashed={!route?.geometry} showLocate />
              </div>
            )}

            {limitBlocked && (
              <Alert tone="error" title="Distance limit exceeded">
                {route?.limitMessage ?? RIDER_DISTANCE_LIMIT_ERROR}
              </Alert>
            )}

            <LocationPicker label="Exact pickup point (optional — defaults to the start)" value={pickup} onChange={setPickup} presets={presets} color="#2563eb" />
            <Field label="Pickup point description" htmlFor="pickup_name" hint="e.g. Main gate, opposite the bus stop">
              <Input id="pickup_name" name="pickup_name" maxLength={120} placeholder={(pickup ?? origin)?.name ?? ""} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Journey details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Vehicle" htmlFor="vehicle">
              <Select id="vehicle" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.make} {v.model} · {v.plate_number}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Seats offered" htmlFor="seats" hint={`Up to ${vehicle.passenger_capacity}`}>
              <Input
                id="seats"
                type="number"
                min={1}
                max={vehicle.passenger_capacity}
                value={seats}
                onChange={(e) => setSeats(Math.max(1, Math.min(vehicle.passenger_capacity, Number(e.target.value) || 1)))}
              />
            </Field>
            <Field label="Departure (Pakistan time)" htmlFor="departure">
              <Input id="departure" name="departure" type="datetime-local" min={min} max={max} required />
            </Field>
            <Field label="Campus" htmlFor="campus_id">
              <Select id="campus_id" name="campus_id" defaultValue={defaultCampus ?? ""}>
                <option value="">Not campus-specific</option>
                {campuses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.university_name} {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            {vehicle.category_code === "bike" && (
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <input type="checkbox" name="helmet" className="size-4 accent-[#0B1F46]" />
                I will carry a helmet for my passenger
              </label>
            )}
            <Field label="Notes for passengers (optional)" htmlFor="notes" className="sm:col-span-2">
              <Textarea id="notes" name="notes" maxLength={500} rows={2} />
            </Field>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <Card className="lg:sticky lg:top-4">
          <CardHeader>
            <CardTitle>Petrol cost sharing</CardTitle>
            <CardDescription>Calculated by the server within the {route?.maxDistanceKm ?? 30} KM Quetta limit.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {!estimate ? (
              <p className={limitBlocked ? "font-medium text-red-600" : "text-slate-500"}>
                {estimateError ?? "Choose start and destination to see the contribution."}
              </p>
            ) : (
              <>
                <Row k="Distance" v={`${estimate.distance_km} km (${route?.source ?? "estimated"})`} />
                {route?.durationMin != null && <Row k="Estimated time" v={`~${route.durationMin} min`} />}
                <Row k="Fuel efficiency" v={`${estimate.mileage_kmpl} km/L`} />
                <Row k="Petrol price" v={`${pkr(estimate.petrol_price_pkr)}/L`} />
                <Row k="Total petrol cost" v={pkr(estimate.total_fuel_cost, { decimals: true })} />
                <p className="text-xs text-slate-500">
                  Shared between you and {seats} passenger(s): you pay your own share and any unfilled seats.
                </p>
                <div className="my-2 border-t" />
                <Row
                  k="Each passenger contributes"
                  v={<b className="text-base text-emerald-700">{pkr(estimate.per_seat_contribution, { decimals: true })}</b>}
                />
                <Row k={`Platform commission (${estimate.commission_rate}%)`} v={`− ${pkr(estimate.commission_per_seat, { decimals: true })}`} />
                <Row k="You receive per passenger" v={<b>{pkr(estimate.net_per_seat, { decimals: true })}</b>} />
              </>
            )}
          </CardContent>
        </Card>
        {error && <Alert tone="error">{error}</Alert>}
        <Button size="lg" variant="brand" className="w-full" disabled={pending || !estimate || limitBlocked}>
          {pending && <Loader2 className="animate-spin" />}
          Publish ride
        </Button>
      </div>
    </form>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-slate-600">{k}</span>
      <span className="text-right">{v}</span>
    </div>
  );
}

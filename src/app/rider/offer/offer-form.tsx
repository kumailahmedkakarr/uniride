"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, X } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage, karachiLocalToIso, pkr } from "@/lib/format";
import { LocationPicker } from "@/components/maps/location-picker";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import type { NamedPlace } from "@/lib/types";

type Vehicle = { id: string; make: string; model: string; plate_number: string; category_code: string; passenger_capacity: number };
type Estimate = { distance_km: number; mileage_kmpl: number; petrol_price_pkr: number; commission_rate: number; total_fuel_cost: number; per_seat_contribution: number; commission_per_seat: number; net_per_seat: number };

export function OfferForm({ vehicles, presets, campuses, maxDays, defaultCampus }: {
  vehicles: Vehicle[]; presets: NamedPlace[]; campuses: { id: string; name: string; university_name: string }[]; maxDays: number; defaultCampus: string | null;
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
  const [route, setRoute] = useState<{ distanceKm: number | null; source: string } | null>(null);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [estimateError, setEstimateError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => { if (seats > vehicle.passenger_capacity) setSeats(vehicle.passenger_capacity); }, [vehicle, seats]);

  // Route distance (Mapbox via server proxy when configured) then the server-side estimate.
  useEffect(() => {
    if (!origin || !destination) { setEstimate(null); setRoute(null); return; }
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/route", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ points: [origin, ...stops, destination].map(({ lat, lng }) => ({ lat, lng })) }) });
      const r = res.ok ? ((await res.json()) as { distanceKm: number | null; source: string }) : { distanceKm: null, source: "estimated" };
      if (cancelled) return;
      setRoute(r);
      const { data, error } = await supabaseBrowser().rpc("estimate_contribution", {
        p_vehicle_id: vehicleId, p_seats: seats, olat: origin.lat, olng: origin.lng, dlat: destination.lat, dlng: destination.lng, p_distance_km: r.distanceKm,
      });
      if (cancelled) return;
      setEstimateError(error ? errorMessage(error) : null);
      setEstimate(error ? null : (data as Estimate));
    })();
    return () => { cancelled = true; };
  }, [origin, destination, stops, seats, vehicleId]);

  const now = new Date();
  const toLocal = (d: Date) => new Date(d.getTime() + 5 * 3600_000).toISOString().slice(0, 16); // Asia/Karachi (UTC+5, no DST)
  const min = toLocal(new Date(now.getTime() + 15 * 60_000));
  const max = toLocal(new Date(now.getTime() + maxDays * 86400_000));

  return (
    <form className="grid gap-4 lg:grid-cols-[1fr_340px]" onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      if (!origin || !destination) return setError("Choose where the ride starts and ends.");
      const pick = pickup ?? origin;
      setError(null);
      start(async () => {
        const { data, error } = await supabaseBrowser().rpc("publish_ride", {
          p_vehicle_id: vehicleId,
          p_origin_name: origin.name, p_origin_lat: origin.lat, p_origin_lng: origin.lng,
          p_destination_name: destination.name, p_destination_lat: destination.lat, p_destination_lng: destination.lng,
          p_pickup_name: String(fd.get("pickup_name") || pick.name), p_pickup_lat: pick.lat, p_pickup_lng: pick.lng,
          p_departure_at: karachiLocalToIso(String(fd.get("departure"))), p_seats: seats,
          p_distance_km: route?.distanceKm ?? null, p_distance_source: route?.source === "mapbox" ? "mapbox" : "estimated",
          p_notes: String(fd.get("notes") || "") || null, p_stops: stops,
          p_helmet_available: fd.get("helmet") === "on", p_campus_id: String(fd.get("campus_id") || "") || null,
        });
        if (error) return setError(errorMessage(error));
        router.push(`/rider/rides/${data}`);
      });
    }}>
      <div className="space-y-4">
        <Card>
          <CardHeader><CardTitle>Route</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <LocationPicker label="Starting from" value={origin} onChange={setOrigin} presets={presets} color="#059669" />
            {stops.map((s, i) => (
              <div key={i} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
                <span>Stop {i + 1}: {s.name}</span>
                <button type="button" aria-label="Remove stop" onClick={() => setStops(stops.filter((_, j) => j !== i))}><X className="size-4" /></button>
              </div>
            ))}
            {addingStop ? <LocationPicker label={`Intermediate stop ${stops.length + 1}`} value={null} presets={presets} color="#d97706"
              onChange={(p) => { if (p) setStops([...stops, p]); setAddingStop(false); }} /> :
              stops.length < 5 && <Button type="button" variant="ghost" size="sm" onClick={() => setAddingStop(true)}><Plus />Add intermediate stop</Button>}
            <LocationPicker label="Going to" value={destination} onChange={setDestination} presets={presets} color="#dc2626" />
            <LocationPicker label="Exact pickup point (optional — defaults to the start)" value={pickup} onChange={setPickup} presets={presets} color="#2563eb" />
            <Field label="Pickup point description" htmlFor="pickup_name" hint="e.g. Main gate, opposite the bus stop">
              <Input id="pickup_name" name="pickup_name" maxLength={120} placeholder={(pickup ?? origin)?.name ?? ""} />
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Journey details</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Vehicle" htmlFor="vehicle"><Select id="vehicle" value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
              {vehicles.map((v) => <option key={v.id} value={v.id}>{v.make} {v.model} · {v.plate_number}</option>)}</Select></Field>
            <Field label="Seats offered" htmlFor="seats" hint={`Up to ${vehicle.passenger_capacity}`}>
              <Input id="seats" type="number" min={1} max={vehicle.passenger_capacity} value={seats} onChange={(e) => setSeats(Math.max(1, Math.min(vehicle.passenger_capacity, Number(e.target.value) || 1)))} />
            </Field>
            <Field label="Departure (Pakistan time)" htmlFor="departure"><Input id="departure" name="departure" type="datetime-local" min={min} max={max} required /></Field>
            <Field label="Campus" htmlFor="campus_id"><Select id="campus_id" name="campus_id" defaultValue={defaultCampus ?? ""}>
              <option value="">Not campus-specific</option>{campuses.map((c) => <option key={c.id} value={c.id}>{c.university_name} {c.name}</option>)}</Select></Field>
            {vehicle.category_code === "bike" && <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="helmet" className="size-4 accent-emerald-600" />I will carry a helmet for my passenger</label>}
            <Field label="Notes for passengers (optional)" htmlFor="notes" className="sm:col-span-2"><Textarea id="notes" name="notes" maxLength={500} rows={2} /></Field>
          </CardContent>
        </Card>
      </div>
      <div className="space-y-4">
        <Card className="lg:sticky lg:top-4">
          <CardHeader><CardTitle>Petrol cost sharing</CardTitle><CardDescription>Calculated by the server. Passengers see the same figure.</CardDescription></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {!estimate ? <p className="text-slate-500">{estimateError ?? "Choose start and destination to see the contribution."}</p> : (
              <>
                <Row k="Distance" v={`${estimate.distance_km} km ${route?.source === "mapbox" ? "(road route)" : "(estimated)"}`} />
                <Row k="Fuel efficiency" v={`${estimate.mileage_kmpl} km/L`} />
                <Row k="Petrol price" v={`${pkr(estimate.petrol_price_pkr)}/L`} />
                <Row k="Total petrol cost" v={pkr(estimate.total_fuel_cost, { decimals: true })} />
                <p className="text-xs text-slate-500">Shared between you and {seats} passenger(s): you pay your own share and any unfilled seats.</p>
                <div className="my-2 border-t" />
                <Row k="Each passenger contributes" v={<b className="text-base text-emerald-700">{pkr(estimate.per_seat_contribution, { decimals: true })}</b>} />
                <Row k={`Platform commission (${estimate.commission_rate}%)`} v={`− ${pkr(estimate.commission_per_seat, { decimals: true })}`} />
                <Row k="You receive per passenger" v={<b>{pkr(estimate.net_per_seat, { decimals: true })}</b>} />
                {route?.source !== "mapbox" && <p className="pt-1 text-xs text-amber-700">Road distance estimated from straight-line distance × road factor; no mapping key is configured.</p>}
              </>
            )}
          </CardContent>
        </Card>
        {error && <Alert tone="error">{error}</Alert>}
        <Button size="lg" className="w-full" disabled={pending || !estimate}>{pending && <Loader2 className="animate-spin" />}Publish ride</Button>
      </div>
    </form>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-2"><span className="text-slate-600">{k}</span><span className="text-right">{v}</span></div>;
}

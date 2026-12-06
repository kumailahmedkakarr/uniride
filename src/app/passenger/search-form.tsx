"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { LocationPicker } from "@/components/maps/location-picker";
import { Field, Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { PASSENGER_DISTANCE_LIMIT_ERROR, evaluateDistanceLimit } from "@/lib/maps/quetta";
import { haversineKm } from "@/lib/fare";
import type { NamedPlace } from "@/lib/types";
import { encodePlace } from "@/lib/place-codec";

export type SearchState = { pickup?: NamedPlace; dest?: NamedPlace; date?: string; from?: string; to?: string; cat?: string; seats?: string; max?: string };

const enc = encodePlace;

export function SearchForm({ presets, initial, compact }: { presets: NamedPlace[]; initial: SearchState; compact?: boolean }) {
  const router = useRouter();
  const [pickup, setPickup] = useState<NamedPlace | null>(initial.pickup ?? null);
  const [dest, setDest] = useState<NamedPlace | null>(initial.dest ?? null);
  const [distanceError, setDistanceError] = useState<string | null>(null);
  const [routeInfo, setRouteInfo] = useState<{ distanceKm: number; durationMin: number | null; maxDistanceKm: number } | null>(null);

  useEffect(() => {
    if (!pickup || !dest) {
      setDistanceError(null);
      setRouteInfo(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const res = await fetch("/api/route", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ points: [pickup, dest].map(({ lat, lng }) => ({ lat, lng })), role: "passenger", context: "search" }),
      });
      if (cancelled) return;
      if (res.ok) {
        const j = (await res.json()) as { distanceKm: number; durationMin: number | null; maxDistanceKm: number; withinLimit: boolean; limitMessage: string | null };
        setRouteInfo({ distanceKm: j.distanceKm, durationMin: j.durationMin, maxDistanceKm: j.maxDistanceKm });
        setDistanceError(j.withinLimit ? null : (j.limitMessage ?? PASSENGER_DISTANCE_LIMIT_ERROR));
      } else {
        const estKm = Math.round(haversineKm(pickup, dest) * 1.3 * 100) / 100;
        const check = evaluateDistanceLimit(estKm, "passenger");
        setRouteInfo({ distanceKm: estKm, durationMin: null, maxDistanceKm: 30 });
        setDistanceError(check.allowed ? null : (check.message ?? PASSENGER_DISTANCE_LIMIT_ERROR));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pickup, dest]);

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (pickup && dest) {
          const vRes = await fetch("/api/rides/validate", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              points: [pickup, dest].map(({ lat, lng }) => ({ lat, lng })),
              role: "passenger",
              actionType: "search",
            }),
          });
          if (!vRes.ok) {
            const j = (await vRes.json().catch(() => null)) as { error?: string } | null;
            setDistanceError(j?.error ?? PASSENGER_DISTANCE_LIMIT_ERROR);
            return;
          }
        }
        const fd = new FormData(e.currentTarget);
        const q = new URLSearchParams();
        if (pickup) q.set("pickup", enc(pickup));
        if (dest) q.set("dest", enc(dest));
        for (const k of ["date", "from", "to", "cat", "seats", "max"]) {
          const v = String(fd.get(k) ?? "");
          if (v) q.set(k, v);
        }
        router.push(`/passenger/find?${q}`);
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-600">Quetta, Balochistan service network</span>
        <span className="rounded-md bg-[#F5F7FB] px-2.5 py-1 font-semibold text-[#0B1F46]">
          Maximum ride distance: {routeInfo?.maxDistanceKm ?? 30} KM
        </span>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <LocationPicker label="Pickup near" value={pickup} onChange={setPickup} presets={presets} />
        <LocationPicker label="Destination" value={dest} onChange={setDest} presets={presets} color="#0B1F46" />
      </div>
      {routeInfo && !distanceError && (
        <p className="text-xs font-medium text-emerald-700">
          Driving distance: {routeInfo.distanceKm} km{routeInfo.durationMin ? ` (~${routeInfo.durationMin} min)` : ""} · Within {routeInfo.maxDistanceKm} KM limit
        </p>
      )}
      {distanceError && <Alert tone="error">{distanceError}</Alert>}
      {!compact && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
          <Field label="Date" htmlFor="date">
            <Input id="date" name="date" type="date" defaultValue={initial.date} />
          </Field>
          <Field label="From" htmlFor="from">
            <Input id="from" name="from" type="time" defaultValue={initial.from} />
          </Field>
          <Field label="To" htmlFor="to">
            <Input id="to" name="to" type="time" defaultValue={initial.to} />
          </Field>
          <Field label="Vehicle" htmlFor="cat">
            <Select id="cat" name="cat" defaultValue={initial.cat ?? ""}>
              <option value="">Any</option>
              <option value="bike">Motorcycle</option>
              <option value="car">Car</option>
            </Select>
          </Field>
          <Field label="Seats" htmlFor="seats">
            <Input id="seats" name="seats" type="number" min={1} max={4} defaultValue={initial.seats ?? "1"} />
          </Field>
          <Field label="Max Rs./seat" htmlFor="max">
            <Input id="max" name="max" type="number" min={0} defaultValue={initial.max} />
          </Field>
        </div>
      )}
      <Button size="lg" variant="brand" className="w-full md:w-auto" disabled={Boolean(distanceError)}>
        <Search />
        Find rides
      </Button>
    </form>
  );
}

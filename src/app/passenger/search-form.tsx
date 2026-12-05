"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { LocationPicker } from "@/components/maps/location-picker";
import { Field, Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { NamedPlace } from "@/lib/types";

export type SearchState = { pickup?: NamedPlace; dest?: NamedPlace; date?: string; from?: string; to?: string; cat?: string; seats?: string; max?: string };

const enc = (p?: NamedPlace) => (p ? `${p.lat.toFixed(6)},${p.lng.toFixed(6)},${p.name}` : "");
export function decodePlace(v?: string): NamedPlace | undefined {
  if (!v) return undefined;
  const [lat, lng, ...rest] = v.split(",");
  const p = { lat: Number(lat), lng: Number(lng), name: rest.join(",").slice(0, 120) };
  return Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 ? p : undefined;
}

export function SearchForm({ presets, initial, compact }: { presets: NamedPlace[]; initial: SearchState; compact?: boolean }) {
  const router = useRouter();
  const [pickup, setPickup] = useState<NamedPlace | null>(initial.pickup ?? null);
  const [dest, setDest] = useState<NamedPlace | null>(initial.dest ?? null);
  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const q = new URLSearchParams();
      if (pickup) q.set("pickup", enc(pickup));
      if (dest) q.set("dest", enc(dest));
      for (const k of ["date", "from", "to", "cat", "seats", "max"]) { const v = String(fd.get(k) ?? ""); if (v) q.set(k, v); }
      router.push(`/passenger/find?${q}`);
    }}>
      <div className="grid gap-4 md:grid-cols-2">
        <LocationPicker label="Pickup near" value={pickup} onChange={setPickup} presets={presets} />
        <LocationPicker label="Destination" value={dest} onChange={setDest} presets={presets} color="#dc2626" />
      </div>
      {!compact && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
          <Field label="Date" htmlFor="date"><Input id="date" name="date" type="date" defaultValue={initial.date} /></Field>
          <Field label="From" htmlFor="from"><Input id="from" name="from" type="time" defaultValue={initial.from} /></Field>
          <Field label="To" htmlFor="to"><Input id="to" name="to" type="time" defaultValue={initial.to} /></Field>
          <Field label="Vehicle" htmlFor="cat"><Select id="cat" name="cat" defaultValue={initial.cat ?? ""}><option value="">Any</option><option value="bike">Motorcycle</option><option value="car">Car</option></Select></Field>
          <Field label="Seats" htmlFor="seats"><Input id="seats" name="seats" type="number" min={1} max={4} defaultValue={initial.seats ?? "1"} /></Field>
          <Field label="Max Rs./seat" htmlFor="max"><Input id="max" name="max" type="number" min={0} defaultValue={initial.max} /></Field>
        </div>
      )}
      <Button size="lg" className="w-full md:w-auto"><Search />Find rides</Button>
    </form>
  );
}

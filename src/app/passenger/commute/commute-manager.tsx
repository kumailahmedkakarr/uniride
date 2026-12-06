"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { commuteSchema } from "@/lib/validation/schemas";
import { errorMessage, humanize } from "@/lib/format";
import { PASSENGER_DISTANCE_LIMIT_ERROR } from "@/lib/maps/quetta";
import { LocationPicker } from "@/components/maps/location-picker";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { NamedPlace } from "@/lib/types";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
type Commute = { id: string; direction: string; days_of_week: number[]; pickup_name: string; destination_name: string; preferred_time: string; flex_minutes: number; vehicle_category: string | null; is_active: boolean };

export function CommuteManager({ userId, commutes, presets, campuses, defaultCampus }: {
  userId: string; commutes: Commute[]; presets: NamedPlace[]; campuses: { id: string; name: string; university_name: string }[]; defaultCampus: string | null;
}) {
  const router = useRouter();
  const [pickup, setPickup] = useState<NamedPlace | null>(null);
  const [dest, setDest] = useState<NamedPlace | null>(null);
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const sb = supabaseBrowser();
  const run = (p: PromiseLike<{ error: unknown }>) => start(async () => { const { error } = await p; if (error) setError(errorMessage(error)); router.refresh(); });

  return (
    <div className="space-y-4">
      {commutes.map((c) => (
        <Card key={c.id}><CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5 text-sm">
          <div><p className="font-semibold">{c.pickup_name} → {c.destination_name}</p>
            <p className="text-slate-500">{humanize(c.direction)} · {c.days_of_week.map((d) => DAYS[d - 1]).join(", ")} · {c.preferred_time.slice(0, 5)} ±{c.flex_minutes} min{c.vehicle_category ? ` · ${humanize(c.vehicle_category)}` : ""}</p></div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={pending} onClick={() => run(sb.from("recurring_commutes").update({ is_active: !c.is_active }).eq("id", c.id))}>{c.is_active ? "Pause" : "Resume"}</Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(sb.from("recurring_commutes").delete().eq("id", c.id))}>Delete</Button>
          </div>
        </CardContent></Card>
      ))}
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Add a commute</CardTitle>
          <span className="rounded-md bg-[#F5F7FB] px-2 py-0.5 text-xs font-semibold text-[#0B1F46]">
            Maximum ride distance: 30 KM
          </span>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            if (!pickup || !dest) return setError("Choose where you travel from and to.");
            const parsed = commuteSchema.safeParse({ direction: fd.get("direction"), days, pickup, destination: dest, preferredTime: fd.get("time"), flexMinutes: fd.get("flex"), vehicleCategory: fd.get("cat") || undefined });
            if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Check the form");
            const v = parsed.data;
            const campusId = String(fd.get("campus") || "") || null;
            const cat = String(fd.get("cat") || "") || null;
            start(async () => {
              setError(null);
              const vRes = await fetch("/api/rides/validate", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                  points: [{ lat: v.pickup.lat, lng: v.pickup.lng }, { lat: v.destination.lat, lng: v.destination.lng }],
                  role: "passenger",
                  actionType: "commute",
                }),
              });
              const vJson = (await vRes.json().catch(() => null)) as { allowed?: boolean; error?: string } | null;
              if (!vRes.ok || !vJson?.allowed) {
                return setError(vJson?.error ?? PASSENGER_DISTANCE_LIMIT_ERROR);
              }
              const { error } = await sb.from("recurring_commutes").insert({
                profile_id: userId, campus_id: campusId, direction: v.direction, days_of_week: v.days,
                pickup_name: v.pickup.name, pickup_lat: v.pickup.lat, pickup_lng: v.pickup.lng,
                destination_name: v.destination.name, destination_lat: v.destination.lat, destination_lng: v.destination.lng,
                preferred_time: v.preferredTime, flex_minutes: v.flexMinutes, vehicle_category: cat,
              });
              if (error) return setError(errorMessage(error));
              setPickup(null); setDest(null); setError(null);
              router.refresh();
            });
          }}>
            <div className="grid gap-4 md:grid-cols-2">
              <LocationPicker label="From" value={pickup} onChange={setPickup} presets={presets} />
              <LocationPicker label="To" value={dest} onChange={setDest} presets={presets} color="#dc2626" />
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Days">
              {DAYS.map((d, i) => (
                <button key={d} type="button" onClick={() => setDays(days.includes(i + 1) ? days.filter((x) => x !== i + 1) : [...days, i + 1].sort())}
                  className={`rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${days.includes(i + 1) ? "bg-emerald-600 text-white ring-emerald-600" : "bg-white text-slate-600 ring-slate-200"}`} aria-pressed={days.includes(i + 1)}>{d}</button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <Field label="Direction" htmlFor="direction"><Select id="direction" name="direction"><option value="to_campus">To campus</option><option value="from_campus">From campus</option></Select></Field>
              <Field label="Time" htmlFor="time"><Input id="time" name="time" type="time" defaultValue="08:00" required /></Field>
              <Field label="Flexibility (min)" htmlFor="flex"><Input id="flex" name="flex" type="number" min={0} max={180} defaultValue={30} /></Field>
              <Field label="Vehicle" htmlFor="cat"><Select id="cat" name="cat"><option value="">Any</option><option value="bike">Motorcycle</option><option value="car">Car</option></Select></Field>
              <Field label="Campus" htmlFor="campus"><Select id="campus" name="campus" defaultValue={defaultCampus ?? ""}><option value="">—</option>{campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <Button disabled={pending}>Save commute</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

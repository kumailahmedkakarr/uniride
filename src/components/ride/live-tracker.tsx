"use client";
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { dateTime } from "@/lib/format";
import { MapView } from "@/components/maps";

/**
 * Shows real GPS points recorded by the provider's device during an
 * in-progress ride (RLS: provider, confirmed passengers and admins only).
 * Nothing is shown — and nothing invented — when no point exists yet.
 */
export function LiveTracker({ rideId, origin, destination }: { rideId: string; origin: { lat: number; lng: number; name: string }; destination: { lat: number; lng: number; name: string } }) {
  const [points, setPoints] = useState<{ lat: number; lng: number; recorded_at: string }[]>([]);
  useEffect(() => {
    const sb = supabaseBrowser();
    sb.from("ride_locations").select("lat, lng, recorded_at").eq("ride_id", rideId).order("recorded_at").limit(500).then(({ data }) => setPoints(data ?? []));
    const ch = sb.channel(`loc-${rideId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ride_locations", filter: `ride_id=eq.${rideId}` },
        (payload) => setPoints((p) => [...p, payload.new as { lat: number; lng: number; recorded_at: string }]))
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [rideId]);
  const last = points.at(-1);
  return (
    <div className="space-y-2">
      <MapView height={300} path={points.map((p) => [p.lat, p.lng] as [number, number])}
        markers={[{ ...origin, label: `Start: ${origin.name}`, color: "#0284c7" }, { ...destination, label: `Destination: ${destination.name}`, color: "#0f172a" },
          ...(last ? [{ lat: last.lat, lng: last.lng, label: "Vehicle (live)", color: "#059669" }] : [])]} />
      <p className="text-xs text-slate-500">{last ? `Last GPS update ${dateTime(last.recorded_at)}` : "Waiting for the ride provider's first GPS update…"}</p>
    </div>
  );
}

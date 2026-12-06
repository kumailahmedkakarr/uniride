"use client";
import { useEffect, useState } from "react";
import { Clock, Navigation, Radio, ShieldCheck } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { dateTime } from "@/lib/format";
import { estimateLiveArrival, QUETTA_CENTER } from "@/lib/maps/quetta";
import { MapView, type MapMarker, type MapRouteLine } from "@/components/maps";

type GpsPoint = {
  lat: number;
  lng: number;
  recorded_at: string;
  speed_mps?: number | null;
  heading?: number | null;
};

/**
 * Live passenger & provider journey tracker.
 * - Subscribes to Supabase Realtime INSERTs on `ride_locations` (RLS enforces participant-only visibility).
 * - Displays pickup, destination, road route geometry, live provider location, remaining KM, and live ETA.
 */
export function LiveTracker({
  rideId,
  origin,
  pickup,
  destination,
  routeGeometry,
  estimatedDurationMin,
  distanceKm,
  status = "in_progress",
}: {
  rideId: string;
  origin: { lat: number; lng: number; name: string };
  pickup?: { lat: number; lng: number; name: string } | null;
  destination: { lat: number; lng: number; name: string };
  routeGeometry?: [number, number][] | null;
  estimatedDurationMin?: number | null;
  distanceKm?: number | null;
  status?: string;
}) {
  const [points, setPoints] = useState<GpsPoint[]>([]);
  const isActive = status === "in_progress";

  useEffect(() => {
    const sb = supabaseBrowser();
    const load = () => {
      sb.from("ride_locations")
        .select("lat, lng, recorded_at, speed_mps, heading")
        .eq("ride_id", rideId)
        .order("recorded_at")
        .limit(500)
        .then(({ data }) => {
          if (data) setPoints(data as GpsPoint[]);
        });
    };
    load();
    if (!isActive) return;

    const ch = sb
      .channel(`loc-${rideId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "ride_locations", filter: `ride_id=eq.${rideId}` },
        (payload) => setPoints((p) => [...p, payload.new as GpsPoint]),
      )
      .subscribe();
    const poll = setInterval(load, 15_000);
    return () => {
      sb.removeChannel(ch);
      clearInterval(poll);
    };
  }, [rideId, isActive]);

  const last = points.at(-1);
  const pickupPt = pickup ?? origin;
  const liveArrival = last ? estimateLiveArrival({ lat: last.lat, lng: last.lng }, destination, last.speed_mps) : null;

  const markers: MapMarker[] = [
    { lat: pickupPt.lat, lng: pickupPt.lng, label: `Pickup: ${pickupPt.name}`, kind: "pickup" },
    { lat: destination.lat, lng: destination.lng, label: `Destination: ${destination.name}`, kind: "dropoff" },
    ...(last && isActive ? [{ lat: last.lat, lng: last.lng, label: "Ride Provider (live GPS)", kind: "vehicle" as const }] : []),
  ];

  const extraPaths: MapRouteLine[] = [];
  if (points.length > 1) {
    extraPaths.push({
      positions: points.map((p) => [p.lat, p.lng] as [number, number]),
      color: "#059669",
      weight: 3.5,
    });
  }

  return (
    <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 text-xs font-semibold">
          {isActive ? (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-[#0B1F46] px-2.5 py-1 text-[#E5AA24]">
              <Radio className="size-3.5 animate-pulse" />
              Live GPS Tracking
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-slate-600">
              <ShieldCheck className="size-3.5" />
              Tracking stopped ({status})
            </span>
          )}
          <span className="rounded-md bg-[#F5F7FB] px-2 py-1 text-[11px] font-medium text-[#0B1F46]">
            Maximum ride distance: 30 KM
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          {distanceKm != null && (
            <span className="inline-flex items-center gap-1 font-medium">
              <Navigation className="size-3.5 text-[#0B1F46]" />
              {liveArrival ? `${liveArrival.remainingKm} km left (${distanceKm} km route)` : `${distanceKm} km route`}
            </span>
          )}
          {(liveArrival?.etaMinutes ?? estimatedDurationMin) != null && (
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
              <Clock className="size-3.5" />
              ETA ~{liveArrival?.etaMinutes ?? estimatedDurationMin} min
            </span>
          )}
        </div>
      </div>

      <MapView
        height={320}
        center={last ? { lat: last.lat, lng: last.lng } : QUETTA_CENTER}
        path={routeGeometry && routeGeometry.length > 1 ? routeGeometry : undefined}
        extraPaths={extraPaths}
        markers={markers}
        showLocate={isActive}
      />

      <p className="px-1 text-xs text-slate-500">
        {!isActive
          ? "Location sharing stopped automatically when this ride ended."
          : last
            ? `Provider GPS updated ${dateTime(last.recorded_at)} · Quetta live map`
            : "Waiting for the confirmed ride provider's device to send its first live GPS fix…"}
      </p>
    </div>
  );
}

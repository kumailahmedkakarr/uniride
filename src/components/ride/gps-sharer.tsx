"use client";
import { useEffect, useRef, useState } from "react";
import { Radio } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

/**
 * Provider-side live location. Uses foreground geolocation only, sends at
 * most one point every 15 s, and stops automatically when the ride is no
 * longer in progress (the DB also rejects points for other ride states).
 * Ride Now trips start sharing automatically (the rider is already online and
 * the passenger is waiting to see them approach); the rider can still stop it.
 */
export function GpsSharer({ rideId, userId, active, autoStart = false }: { rideId: string; userId: string; active: boolean; autoStart?: boolean }) {
  const [on, setOn] = useState(autoStart);
  const [status, setStatus] = useState<string | null>(null);
  const watch = useRef<number | null>(null);
  const lastSent = useRef(0);

  useEffect(() => {
    if (!on || !active) return;
    if (!navigator.geolocation) { setStatus("Location unavailable on this device"); setOn(false); return; }
    const sb = supabaseBrowser();
    watch.current = navigator.geolocation.watchPosition(
      async (pos) => {
        if (Date.now() - lastSent.current < 15_000) return;
        lastSent.current = Date.now();
        const { error } = await sb.from("ride_locations").insert({
          ride_id: rideId, recorded_by: userId, lat: pos.coords.latitude, lng: pos.coords.longitude,
          accuracy_m: pos.coords.accuracy, heading: pos.coords.heading, speed_mps: pos.coords.speed,
        });
        setStatus(error ? `Not shared: ${error.message}` : `Shared at ${new Date().toLocaleTimeString()}`);
        if (error) setOn(false);
      },
      // Only a denied permission stops sharing. A timeout or weak signal (indoors,
      // under a roof) is temporary, and the watch keeps delivering fixes once it recovers.
      (err) => {
        if (err.code === 1) { setStatus("Location permission denied"); setOn(false); }
        else setStatus("Weak GPS signal — still trying…");
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
    return () => { if (watch.current !== null) navigator.geolocation.clearWatch(watch.current); };
  }, [on, active, rideId, userId]);

  if (!active) return null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant={on ? "dark" : "outline"} size="sm" onClick={() => setOn((v) => !v)}><Radio className={on ? "animate-pulse" : ""} />{on ? "Stop sharing location" : "Share live location"}</Button>
      <span className="text-xs text-slate-500">{status ?? "Passengers and the safety team can follow the trip while sharing is on."}</span>
    </div>
  );
}

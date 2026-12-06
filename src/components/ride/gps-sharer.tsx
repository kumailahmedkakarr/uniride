"use client";
import { useEffect, useRef, useState } from "react";
import { Radio, ShieldCheck } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

/**
 * Provider-side live GPS location sharer.
 * - Uses foreground device geolocation only (never mocked or continuous background tracking).
 * - Sends updates periodically (~15s) ONLY while the confirmed ride is in_progress.
 * - Stops automatically when the ride completes or cancels (RLS also rejects updates outside in_progress).
 */
export function GpsSharer({
  rideId,
  userId,
  active,
  autoStart = false,
}: {
  rideId: string;
  userId: string;
  active: boolean;
  autoStart?: boolean;
}) {
  const [on, setOn] = useState(autoStart);
  const [status, setStatus] = useState<string | null>(null);
  const watch = useRef<number | null>(null);
  const lastSent = useRef(0);

  useEffect(() => {
    if (!active) {
      setOn(false);
      if (watch.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watch.current);
        watch.current = null;
      }
      setStatus("Ride ended — live GPS sharing stopped automatically.");
      return;
    }
    if (!on) return;
    if (!navigator.geolocation) {
      setStatus("GPS location is unavailable on this device.");
      setOn(false);
      return;
    }
    const sb = supabaseBrowser();
    setStatus("Requesting GPS permission…");
    watch.current = navigator.geolocation.watchPosition(
      async (pos) => {
        if (Date.now() - lastSent.current < 15_000) return;
        lastSent.current = Date.now();
        const { error } = await sb.from("ride_locations").insert({
          ride_id: rideId,
          recorded_by: userId,
          provider_id: userId,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy_m: pos.coords.accuracy,
          heading: pos.coords.heading,
          speed_mps: pos.coords.speed,
        });
        setStatus(
          error
            ? `Live sharing paused: ${error.message}`
            : `Live GPS shared at ${new Date().toLocaleTimeString()}`,
        );
        if (error) setOn(false);
      },
      (err) => {
        if (err.code === 1) {
          setStatus("Location permission denied. Allow location access so your confirmed passenger can track arrival.");
          setOn(false);
        } else {
          setStatus("Weak GPS signal — retrying automatically…");
        }
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
    return () => {
      if (watch.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watch.current);
        watch.current = null;
      }
    };
  }, [on, active, rideId, userId]);

  if (!active) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <ShieldCheck className="size-4 text-slate-500" />
        <span>Live GPS sharing is off when the ride is not in progress.</span>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#0B1F46]/15 bg-[#F5F7FB] px-3.5 py-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <Button type="button" variant={on ? "brand" : "outline"} size="sm" onClick={() => setOn((v) => !v)}>
          <Radio className={on ? "animate-pulse text-[#E5AA24]" : ""} />
          {on ? "Sharing Live GPS" : "Share Live GPS"}
        </Button>
        <span className="text-xs font-medium text-[#0B1F46]">
          {status ?? "Location is shared only with confirmed participants during this ride."}
        </span>
      </div>
      <span className="text-[11px] font-semibold text-slate-500">Auto-stops on completion</span>
    </div>
  );
}

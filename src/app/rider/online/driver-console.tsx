"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MapPin, Power, Star } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage, humanize, pkr } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState } from "@/components/ui/misc";

type Vehicle = { id: string; make: string; model: string; plate_number: string; category_code: string; passenger_capacity: number };
type Req = { id: string; pickup_name: string; dropoff_name: string; seats: number; vehicle_category: string | null; payment_method: string; distance_km: number;
  quoted_contribution: number; note: string | null; expires_at: string; pickup_km: number; passenger_name: string; passenger_category: string; passenger_rating: number; passenger_rating_count: number };

const getPos = () => new Promise<GeolocationPosition>((res, rej) =>
  navigator.geolocation ? navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 15000, maximumAge: 15000 }) : rej(new Error("no geolocation")));

export function DriverConsole({ vehicles, initialOnline, initialVehicle, busyRideId }: { vehicles: Vehicle[]; initialOnline: boolean; initialVehicle: string | null; busyRideId: string | null }) {
  const router = useRouter();
  const sb = supabaseBrowser();
  const [vehicleId, setVehicleId] = useState(initialVehicle ?? vehicles[0].id);
  const [online, setOnline] = useState(initialOnline);
  const [requests, setRequests] = useState<Req[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const watch = useRef<number | null>(null);
  const lastSent = useRef(0);

  const load = useCallback(async () => {
    const { data, error } = await sb.rpc("get_nearby_instant_requests");
    if (!error) setRequests((data ?? []) as Req[]);
  }, [sb]);

  // While online: stream location (max every 20 s), refresh requests on notifications and every 10 s.
  useEffect(() => {
    if (!online) { setRequests([]); return; }
    load();
    if (navigator.geolocation) {
      watch.current = navigator.geolocation.watchPosition(async (p) => {
        if (Date.now() - lastSent.current < 20_000) return;
        lastSent.current = Date.now();
        const { error } = await sb.rpc("update_driver_location", { p_lat: p.coords.latitude, p_lng: p.coords.longitude });
        if (error) { setOnline(false); setError(errorMessage(error)); }
      }, (err) => setError(err.code === 1 ? "Location permission is needed to stay online" : "Weak GPS signal — still trying…"), { enableHighAccuracy: true, maximumAge: 15000 });
    }
    const ch = sb.channel("driver-notifs").on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, load).subscribe();
    const poll = setInterval(load, 10_000);
    return () => { if (watch.current !== null) navigator.geolocation.clearWatch(watch.current); sb.removeChannel(ch); clearInterval(poll); };
  }, [online, load, sb]);

  const toggle = () => start(async () => {
    setError(null);
    if (online) { await sb.rpc("set_driver_offline"); setOnline(false); return; }
    try {
      const p = await getPos();
      const { error } = await sb.rpc("set_driver_online", { p_vehicle_id: vehicleId, p_lat: p.coords.latitude, p_lng: p.coords.longitude });
      if (error) return setError(errorMessage(error));
      setOnline(true);
    } catch { setError("Allow location access to go online. Your real location is required to match nearby passengers."); }
  });

  return (
    <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
      <Card>
        <CardContent className="space-y-4 pt-5 text-center">
          <button onClick={toggle} disabled={pending} aria-pressed={online}
            className={`mx-auto flex size-36 flex-col items-center justify-center rounded-full text-lg font-bold shadow-lg transition ${online ? "bg-emerald-600 text-white ring-8 ring-emerald-100" : "bg-slate-900 text-white"}`}>
            <Power className="mb-1 size-8" />{online ? "ONLINE" : "GO ONLINE"}
          </button>
          <p className="text-sm text-slate-500">{online ? "You will see requests within your area. Tap to go offline." : "Offline — you won't receive requests."}</p>
          <Select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} disabled={online} aria-label="Vehicle">
            {vehicles.map((v) => <option key={v.id} value={v.id}>{v.make} {v.model} · {v.plate_number}</option>)}
          </Select>
          {busyRideId && <Alert tone="info">You have a ride in progress. <Link className="underline" href="/rider/active">Open trip controls</Link></Alert>}
          {error && <Alert tone="error">{error}</Alert>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Requests near you</CardTitle></CardHeader>
        <CardContent>
          {!online ? <EmptyState title="Go online to see requests" /> : requests.length === 0 ? <EmptyState title="Waiting for requests…" description="New requests appear here automatically." /> : (
            <ul className="space-y-3">{requests.map((r) => (
              <li key={r.id} className="rounded-2xl p-4 ring-1 ring-slate-200">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 text-sm">
                    <p className="flex items-center gap-1 font-semibold"><MapPin className="size-4 text-emerald-600" />{r.pickup_name} <span className="font-normal text-slate-500">({r.pickup_km} km away)</span></p>
                    <p className="flex items-center gap-1"><MapPin className="size-4 text-red-600" />{r.dropoff_name} · {r.distance_km} km trip</p>
                    <p className="mt-1 text-slate-500">{r.passenger_name} · {humanize(r.passenger_category)} · <Star className="inline size-3 fill-amber-400 text-amber-400" /> {Number(r.passenger_rating).toFixed(1)} · {r.seats} seat(s) · {humanize(r.payment_method)}</p>
                    {r.note && <p className="mt-1 italic">“{r.note}”</p>}
                  </div>
                  <div className="text-right">
                    <p className="text-xl font-bold text-emerald-700">{pkr(r.quoted_contribution, { decimals: true })}</p>
                    <p className="text-xs text-slate-500">max petrol share</p>
                    <Button className="mt-2" disabled={pending} onClick={() => start(async () => {
                      const { error } = await sb.rpc("accept_instant_request", { p_request_id: r.id });
                      if (error) { setError(errorMessage(error)); return load(); }
                      router.push("/rider/active");
                    })}>Accept</Button>
                  </div>
                </div>
              </li>))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

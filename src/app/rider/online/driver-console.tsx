"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Bike, Car, Clock, Loader2, MessageSquare, Navigation, Power, Star, X } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage, humanize, pkr } from "@/lib/format";
import { MapView, type MapMarker } from "@/components/maps";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Vehicle = { id: string; make: string; model: string; plate_number: string; category_code: string; passenger_capacity: number };
type Req = { id: string; pickup_name: string; pickup_lat: number; pickup_lng: number; dropoff_name: string; dropoff_lat: number; dropoff_lng: number;
  seats: number; vehicle_category: string | null; payment_method: string; distance_km: number; quoted_contribution: number; note: string | null; expires_at: string;
  pickup_km: number; passenger_name: string; passenger_category: string; passenger_rating: number; passenger_rating_count: number };

const getPos = () => new Promise<GeolocationPosition>((res, rej) =>
  navigator.geolocation ? navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 15000, maximumAge: 15000 }) : rej(new Error("no geolocation")));

export function DriverConsole({ vehicles, initialOnline, initialVehicle, busyRideId, commissionRate }: {
  vehicles: Vehicle[]; initialOnline: boolean; initialVehicle: string | null; busyRideId: string | null; commissionRate: number;
}) {
  const router = useRouter();
  const sb = supabaseBrowser();
  const [vehicleId, setVehicleId] = useState(initialVehicle ?? vehicles[0].id);
  const [online, setOnline] = useState(initialOnline);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const [requests, setRequests] = useState<Req[]>([]);
  const [focus, setFocus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const watch = useRef<number | null>(null);
  const lastSent = useRef(0);
  const vehicle = vehicles.find((v) => v.id === vehicleId)!;

  const load = useCallback(async () => {
    const { data, error } = await sb.rpc("get_nearby_instant_requests");
    if (!error) setRequests((data ?? []) as Req[]);
  }, [sb]);

  // Show where the rider is even while offline (from the device, never invented).
  useEffect(() => { getPos().then((p) => setMe({ lat: p.coords.latitude, lng: p.coords.longitude })).catch(() => undefined); }, []);

  // While online: stream location (max every 20 s), refresh requests on notifications and every 10 s.
  useEffect(() => {
    if (!online) { setRequests([]); return; }
    load();
    if (navigator.geolocation) {
      watch.current = navigator.geolocation.watchPosition(async (p) => {
        setMe({ lat: p.coords.latitude, lng: p.coords.longitude });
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
      setMe({ lat: p.coords.latitude, lng: p.coords.longitude });
      const { error } = await sb.rpc("set_driver_online", { p_vehicle_id: vehicleId, p_lat: p.coords.latitude, p_lng: p.coords.longitude });
      if (error) return setError(errorMessage(error));
      setOnline(true);
    } catch { setError("Allow location access to go online. Your real location is required to match nearby passengers."); }
  });

  const accept = (r: Req) => start(async () => {
    const { error } = await sb.rpc("accept_instant_request", { p_request_id: r.id });
    if (error) { setError(errorMessage(error)); return load(); }
    router.push("/rider/active");
  });

  const focused = requests.find((r) => r.id === focus) ?? null;
  const markers: MapMarker[] = [];
  if (me) markers.push({ ...me, label: "You", kind: "vehicle" });
  if (focused) {
    markers.push({ lat: focused.pickup_lat, lng: focused.pickup_lng, label: `Pickup: ${focused.pickup_name}`, kind: "pickup" });
    markers.push({ lat: focused.dropoff_lat, lng: focused.dropoff_lng, label: `Drop-off: ${focused.dropoff_name}`, kind: "dropoff" });
  } else {
    requests.forEach((r) => markers.push({ lat: r.pickup_lat, lng: r.pickup_lng, label: `${r.passenger_name} · ${r.pickup_name}`, kind: "pickup" }));
  }
  const path = focused ? ([[focused.pickup_lat, focused.pickup_lng], [focused.dropoff_lat, focused.dropoff_lng]] as [number, number][]) : undefined;

  // Keep pins clear of the panel: measure it instead of guessing its height.
  const sheet = useRef<HTMLElement>(null);
  const [view, setView] = useState({ desktop: false, sheetH: 400 });
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1024px)");
    const f = () => setView({ desktop: m.matches, sheetH: sheet.current?.offsetHeight ?? 400 });
    f(); m.addEventListener("change", f);
    const ro = new ResizeObserver(f); if (sheet.current) ro.observe(sheet.current);
    return () => { m.removeEventListener("change", f); ro.disconnect(); };
  }, []);
  const fitPadding: [number, number, number, number] = view.desktop ? [70, 60, 60, 460] : [70, 40, view.sheetH + 30, 40];
  const VIcon = vehicle.category_code === "car" ? Car : Bike;

  return (
    <div className="absolute inset-0">
      <MapView bare height="100%" markers={markers} path={path} dashed fitPadding={fitPadding} />

      {/* Status pill */}
      <div className="pointer-events-none absolute inset-x-0 top-3 z-[1000] flex justify-center px-3 lg:left-[440px]">
        <div className={cn("flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold shadow-lg", online ? "bg-emerald-600 text-white" : "bg-white text-slate-900")}>
          <span className={cn("size-2.5 rounded-full", online ? "animate-pulse bg-white" : "bg-slate-400")} />
          {online ? (requests.length ? `${requests.length} request${requests.length > 1 ? "s" : ""} nearby` : "You're online · finding requests") : "You're offline"}
        </div>
      </div>

      <section ref={sheet} aria-label="Driver panel" className="absolute inset-x-0 bottom-0 z-[1000] flex max-h-[75%] animate-sheet-up flex-col rounded-t-3xl bg-white shadow-[0_-10px_40px_rgba(15,23,42,.18)] lg:inset-x-auto lg:bottom-auto lg:left-4 lg:top-4 lg:max-h-[calc(100%-2rem)] lg:w-[420px] lg:rounded-3xl">
        <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-slate-200 lg:hidden" />

        {/* GO button, Uber style */}
        <div className="flex items-center gap-4 p-4 pb-3">
          <button onClick={toggle} disabled={pending} aria-pressed={online} aria-label={online ? "Go offline" : "Go online"}
            className={cn("relative grid size-16 shrink-0 place-items-center rounded-full text-sm font-black tracking-wide text-white shadow-lg transition active:scale-95",
              online ? "bg-red-600" : "bg-emerald-600")}>
            {!online && <span className="absolute inset-0 animate-ping-slow rounded-full bg-emerald-500" />}
            <span className="relative">{pending ? <Loader2 className="size-6 animate-spin" /> : online ? <Power className="size-6" /> : "GO"}</span>
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-bold">{online ? "You're online" : "Ready to drive?"}</p>
            <p className="text-sm text-slate-500">{online ? "Tap the red button to go offline." : "Go online to get Ride Now requests near you."}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 px-4 pb-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-slate-100"><VIcon className="size-4 text-slate-700" /></span>
          {vehicles.length > 1 && !online ? (
            <Select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} aria-label="Vehicle" className="h-10">
              {vehicles.map((v) => <option key={v.id} value={v.id}>{v.make} {v.model} · {v.plate_number}</option>)}
            </Select>
          ) : <span className="truncate text-sm font-medium">{vehicle.make} {vehicle.model} · {vehicle.plate_number}</span>}
        </div>

        {busyRideId && (
          <Link href="/rider/active" className="mx-4 mb-3 flex items-center gap-3 rounded-2xl bg-slate-900 p-3 text-sm text-white">
            <Navigation className="size-5 text-emerald-400" /><span className="flex-1 font-semibold">Trip in progress — open trip controls</span>
          </Link>
        )}
        {error && <p className="mx-4 mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}

        <div className="min-h-0 flex-1 overflow-y-auto border-t border-slate-100 p-4">
          {!online ? (
            <ul className="space-y-3 text-sm text-slate-600">
              <li className="flex gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold">1</span>Go online — your live location is shared only for matching.</li>
              <li className="flex gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold">2</span>Accept a nearby request. The first rider to accept gets it.</li>
              <li className="flex gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold">3</span>Ask for the 4-digit pickup code, drive, then the drop-off code.</li>
            </ul>
          ) : requests.length === 0 ? (
            <div className="py-6 text-center">
              <span className="relative mx-auto grid size-12 place-items-center">
                <span className="absolute inset-0 animate-ping-slow rounded-full bg-emerald-400" /><span className="relative size-3 rounded-full bg-emerald-600" />
              </span>
              <p className="mt-3 font-semibold">Waiting for requests…</p>
              <p className="text-sm text-slate-500">New requests appear here automatically. Keep this screen open.</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {requests.map((r) => (
                <RequestCard key={r.id} r={r} commissionRate={commissionRate} focused={focus === r.id} pending={pending}
                  onFocus={() => setFocus(focus === r.id ? null : r.id)} onAccept={() => accept(r)} />
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

function RequestCard({ r, commissionRate, focused, pending, onFocus, onAccept }: { r: Req; commissionRate: number; focused: boolean; pending: boolean; onFocus: () => void; onAccept: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.round((new Date(r.expires_at).getTime() - now) / 1000));
  const yours = Math.round(Number(r.quoted_contribution) * (1 - commissionRate / 100) * 100) / 100;
  return (
    <li className={cn("overflow-hidden rounded-2xl ring-1 transition", focused ? "ring-2 ring-slate-900" : "ring-slate-200")}>
      <button onClick={onFocus} className="w-full p-4 text-left">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-2xl font-bold tracking-tight">{pkr(yours, { decimals: true })}</p>
            <p className="text-xs text-slate-500">your share after {commissionRate}% · passenger pays {pkr(r.quoted_contribution, { decimals: true })} {humanize(r.payment_method).toLowerCase()}</p>
          </div>
          <span className={cn("flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold", left < 60 ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-700")}>
            <Clock className="size-3" />{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
          </span>
        </div>
        <div className="mt-3 space-y-1.5 text-sm">
          <p className="flex items-center gap-2"><span className="size-2.5 shrink-0 rounded-full bg-emerald-600" /><span className="truncate">{r.pickup_name}</span><span className="ml-auto shrink-0 text-xs text-slate-500">{r.pickup_km} km away</span></p>
          <p className="flex items-center gap-2"><span className="size-2.5 shrink-0 bg-slate-900" /><span className="truncate font-medium">{r.dropoff_name}</span><span className="ml-auto shrink-0 text-xs text-slate-500">{r.distance_km} km trip</span></p>
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
          {r.passenger_name} · {humanize(r.passenger_category)} · <Star className="size-3 fill-amber-400 text-amber-400" />{Number(r.passenger_rating).toFixed(1)} · {r.seats} seat(s)
        </p>
        {r.note && <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-slate-50 p-2 text-xs text-slate-700"><MessageSquare className="mt-0.5 size-3 shrink-0" />{r.note}</p>}
      </button>
      <div className="flex gap-2 px-4 pb-4">
        {focused && <Button variant="soft" size="lg" className="px-4" onClick={onFocus} aria-label="Hide route"><X /></Button>}
        <Button size="lg" variant="brand" className="flex-1" disabled={pending || left === 0} onClick={onAccept}>{pending && <Loader2 className="animate-spin" />}Accept</Button>
      </div>
    </li>
  );
}

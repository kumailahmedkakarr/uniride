"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, Banknote, Bike, Building2, Car, ChevronDown, Crosshair, Loader2, MapPin, MessageSquare, Minus, Plus, Search, Smartphone, Star, X,
} from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage, pkr } from "@/lib/format";
import { haversineKm } from "@/lib/fare";
import { MapView, type MapMarker } from "@/components/maps";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { NamedPlace } from "@/lib/types";

import { PASSENGER_DISTANCE_LIMIT_ERROR } from "@/lib/maps/quetta";

type Quote = { distance_km: number; max_distance_km?: number; estimated_duration_minutes?: number; contribution: number; commission: number; commission_rate: number; provider_share: number; total_fuel_cost: number; mileage_kmpl: number; petrol_price_pkr: number; drivers_nearby: number };
export type Live = {
  id: string; status: string; pickup_name: string; dropoff_name: string; seats: number; quoted_contribution: number; expires_at: string; ride_id: string | null;
  pickup_lat?: number; pickup_lng?: number; dropoff_lat?: number; dropoff_lng?: number;
};
type Cat = "bike" | "car";
type Picking = { target: "pickup" | "dest"; onMap: boolean } | null;
type RoutePreview = { distanceKm: number | null; durationMin?: number | null; source: string; geometry?: [number, number][] | null; withinLimit?: boolean; maxDistanceKm?: number; limitMessage?: string | null };

const OPTIONS: { cat: Cat; name: string; icon: typeof Bike; capacity: string; max: number }[] = [
  { cat: "bike", name: "URS Bike", icon: Bike, capacity: "1 passenger · helmet provided", max: 1 },
  { cat: "car", name: "URS Car", icon: Car, capacity: "Up to 4 passengers", max: 4 },
];

/** "Near BUITEMS City Campus" when a known place is close, otherwise rounded coordinates. */
function labelFor(lat: number, lng: number, presets: NamedPlace[]) {
  let best: { p: NamedPlace; d: number } | null = null;
  for (const p of presets) {
    const d = haversineKm({ lat, lng }, p);
    if (!best || d < best.d) best = { p, d };
  }
  if (best && best.d <= 0.35) return `Near ${best.p.name.replace(/^[^:]+:\s*/, "")}`;
  return `Current location · ${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

function placeIcon(p: NamedPlace) {
  if (p.name.includes(":")) return Star; // saved places are "Label: name"
  if (/campus/i.test(p.name)) return Building2;
  return MapPin;
}

export function RideNow({ presets, initial, methods, testMode, timeoutMin, initialDest }: {
  presets: NamedPlace[]; initial: Live | null; methods: string[]; testMode: boolean; timeoutMin: number; initialDest?: NamedPlace;
}) {
  const router = useRouter();
  const sb = supabaseBrowser();
  const [pickup, setPickup] = useState<NamedPlace | null>(null);
  const [dest, setDest] = useState<NamedPlace | null>(initialDest ?? null);
  const [picking, setPicking] = useState<Picking>(null);
  const [gps, setGps] = useState<"idle" | "locating" | "ok" | "denied" | "unavailable">("idle");
  const [cat, setCat] = useState<Cat>("bike");
  const [seats, setSeats] = useState(1);
  const [method, setMethod] = useState(methods[0] ?? "cash");
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const [showFare, setShowFare] = useState(false);
  const [route, setRoute] = useState<RoutePreview | null>(null);
  const [quotes, setQuotes] = useState<Partial<Record<Cat, Quote | null>>>({});
  const [quoting, setQuoting] = useState(false);
  const [live, setLive] = useState<Live | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Live location is fetched only when the user explicitly requests it.
  const locate = () => {
    if (!navigator.geolocation) return setGps("unavailable");
    setGps("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => { setGps("ok"); setPickup({ name: labelFor(pos.coords.latitude, pos.coords.longitude, presets), lat: pos.coords.latitude, lng: pos.coords.longitude }); },
      (err) => setGps(err.code === 1 ? "denied" : "unavailable"),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  };

  // Server quotes for both vehicle types (road distance + 30 KM enforcement via authenticated proxy).
  useEffect(() => {
    if (!pickup || !dest) { setQuotes({}); setRoute(null); setError(null); return; }
    let cancelled = false;
    setQuoting(true);
    setError(null);
    (async () => {
      const res = await fetch("/api/route", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ points: [pickup, dest].map(({ lat, lng }) => ({ lat, lng })), role: "passenger", context: "instant_quote" }),
      });
      const r: RoutePreview = res.ok ? ((await res.json()) as RoutePreview) : { distanceKm: null, source: "estimated", withinLimit: true };
      if (cancelled) return;
      setRoute(r);
      if (r.withinLimit === false) {
        setQuotes({ bike: null, car: null });
        setError(r.limitMessage ?? PASSENGER_DISTANCE_LIMIT_ERROR);
        setQuoting(false);
        return;
      }
      const results = await Promise.all(OPTIONS.map((o) =>
        sb.rpc("quote_instant_ride", { p_seats: o.cat === "bike" ? 1 : seats, p_category: o.cat, olat: pickup.lat, olng: pickup.lng, dlat: dest.lat, dlng: dest.lng, p_distance_km: r.distanceKm })));
      if (cancelled) return;
      const next: Partial<Record<Cat, Quote | null>> = {};
      OPTIONS.forEach((o, i) => { next[o.cat] = results[i].error ? null : (results[i].data as Quote); });
      const firstError = results.find((x) => x.error)?.error;
      setError(results.every((x) => x.error) && firstError ? errorMessage(firstError) : null);
      setQuotes(next);
      setQuoting(false);
    })();
    return () => { cancelled = true; };
  }, [pickup, dest, seats, sb]);

  // Live status of a searching request: realtime + a fallback poll.
  useEffect(() => {
    if (!live) return;
    const check = async () => {
      const { data } = await sb.from("instant_requests").select("id, status, pickup_name, dropoff_name, seats, quoted_contribution, expires_at, ride_id, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng").eq("id", live.id).maybeSingle();
      if (!data) return;
      if (data.status === "accepted" && data.ride_id) router.push(`/passenger/rides/${data.ride_id}`);
      else setLive(data as Live);
    };
    const ch = sb.channel(`instant-${live.id}`).on("postgres_changes", { event: "UPDATE", schema: "public", table: "instant_requests", filter: `id=eq.${live.id}` }, check).subscribe();
    const poll = setInterval(check, 8000);
    return () => { sb.removeChannel(ch); clearInterval(poll); };
  }, [live?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const quote = quotes[cat] ?? null;
  const option = OPTIONS.find((o) => o.cat === cat)!;

  const request = () => start(async () => {
    if (!pickup || !dest || !quote) return;
    setError(null);
    const vRes = await fetch("/api/rides/validate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        points: [pickup, dest].map(({ lat, lng }) => ({ lat, lng })),
        role: "passenger",
        actionType: "instant_request",
        claimedDistanceKm: route?.distanceKm ?? quote.distance_km,
      }),
    });
    const vJson = (await vRes.json().catch(() => null)) as (RoutePreview & { allowed?: boolean; error?: string }) | null;
    if (!vRes.ok || !vJson?.allowed) {
      setError(vJson?.error ?? PASSENGER_DISTANCE_LIMIT_ERROR);
      return;
    }

    const src = vJson.source === "mapbox" || vJson.source === "osrm" ? vJson.source : "estimated";
    const { data, error } = await sb.rpc("request_instant_ride", {
      p_pickup_name: pickup.name, p_pickup_lat: pickup.lat, p_pickup_lng: pickup.lng,
      p_dropoff_name: dest.name, p_dropoff_lat: dest.lat, p_dropoff_lng: dest.lng,
      p_seats: cat === "bike" ? 1 : seats, p_category: cat, p_payment_method: method, p_distance_km: vJson.distanceKm,
      p_distance_source: src, p_note: note.trim() || null,
    });
    if (error) return setError(errorMessage(error));
    setLive({
      id: data as string, status: "searching", pickup_name: pickup.name, dropoff_name: dest.name, seats: cat === "bike" ? 1 : seats, quoted_contribution: quote.contribution,
      expires_at: new Date(Date.now() + timeoutMin * 60_000).toISOString(), ride_id: null, pickup_lat: pickup.lat, pickup_lng: pickup.lng, dropoff_lat: dest.lat, dropoff_lng: dest.lng,
    });
  });

  // ---- Map content -----------------------------------------------------
  const markers: MapMarker[] = [];
  const p0 = live?.pickup_lat != null ? { lat: live.pickup_lat, lng: live.pickup_lng!, name: live.pickup_name } : pickup;
  const d0 = live?.dropoff_lat != null ? { lat: live.dropoff_lat, lng: live.dropoff_lng!, name: live.dropoff_name } : dest;
  if (p0) markers.push({ ...p0, label: p0.name, kind: "pickup" });
  if (d0) markers.push({ ...d0, label: d0.name, kind: "dropoff" });
  if (picking?.onMap) presets.slice(0, 20).forEach((p) => markers.push({ ...p, label: p.name, color: "#0B1F46" }));
  const path =
    !picking?.onMap && route?.geometry && route.geometry.length > 1
      ? route.geometry
      : p0 && d0 && !picking?.onMap
        ? ([[p0.lat, p0.lng], [d0.lat, d0.lng]] as [number, number][])
        : undefined;
  const isStraightFallback = !(route?.geometry && route.geometry.length > 1);

  // Keep both pins visible beside (desktop) or above (mobile) the panel.
  const [view, setView] = useState({ desktop: false, h: 800 });
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1024px)");
    const f = () => setView({ desktop: m.matches, h: window.innerHeight });
    f(); m.addEventListener("change", f); window.addEventListener("resize", f);
    return () => { m.removeEventListener("change", f); window.removeEventListener("resize", f); };
  }, []);
  const fitPadding: [number, number, number, number] = view.desktop ? [60, 60, 60, 460] : [50, 40, Math.round(view.h * 0.62), 40];

  return (
    <div className="absolute inset-0">
      <MapView bare height="100%" markers={markers} path={path} dashed={isStraightFallback} fitPadding={fitPadding} showLocate
        onClick={picking?.onMap ? (pt) => {
          const place = { name: `Pinned point · ${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)}`, ...pt };
          if (picking.target === "pickup") setPickup(place); else setDest(place);
          setPicking(null);
        } : undefined} />

      {picking?.onMap && (
        <div className="pointer-events-none absolute inset-x-0 top-3 z-[1000] flex justify-center px-3">
          <div className="pointer-events-auto flex items-center gap-3 rounded-full bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg">
            Tap the map to set {picking.target === "pickup" ? "pickup" : "destination"}
            <button onClick={() => setPicking({ ...picking, onMap: false })} aria-label="Cancel map selection" className="rounded-full bg-white/15 p-1"><X className="size-4" /></button>
          </div>
        </div>
      )}

      {!picking?.onMap && (
        <section aria-label="Ride request" className="absolute inset-x-0 bottom-0 z-[1000] flex max-h-[80%] animate-sheet-up flex-col rounded-t-3xl bg-white shadow-[0_-10px_40px_rgba(15,23,42,.18)] lg:inset-x-auto lg:bottom-4 lg:left-4 lg:top-4 lg:max-h-none lg:w-[420px] lg:rounded-3xl">
          <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-slate-200 lg:hidden" />
          {live ? (
            <Searching live={live} totalSec={timeoutMin * 60} pending={pending} error={error}
              onCancel={() => start(async () => {
                const { error } = await sb.rpc("cancel_instant_request", { p_request_id: live.id });
                if (error) setError(errorMessage(error)); else setLive(null);
              })}
              onRetry={() => { setLive(null); setError(null); }} />
          ) : picking ? (
            <PlaceChooser target={picking.target} presets={presets} gps={gps}
              onClose={() => setPicking(null)} onMap={() => setPicking({ ...picking, onMap: true })}
              onCurrent={() => { locate(); setPicking(null); }}
              onPick={(p) => { if (picking.target === "pickup") setPickup(p); else setDest(p); setPicking(null); }} />
          ) : !dest || !pickup ? (
            <div className="overflow-y-auto p-5 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 className="text-2xl font-bold tracking-tight">Distance to distance</h1>
                <span className="rounded-md bg-[#0B1F46] px-2 py-0.5 text-[11px] font-semibold text-[#E5AA24]">
                  Quetta · Max 30 KM
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Enter your start (From) and destination (To), or tap Live GPS only when you want to share your location.
              </p>
              <TripFields
                pickup={pickup}
                dest={dest}
                gps={gps}
                onPickup={() => setPicking({ target: "pickup", onMap: false })}
                onDest={() => setPicking({ target: "dest", onMap: false })}
                onLocate={locate}
              />
              {gps === "denied" && !pickup && <p className="mt-2 text-xs text-amber-700">Location permission is off. Search your pickup or tap the map, or allow GPS in your browser.</p>}
              {!pickup && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={locate} disabled={gps === "locating"}>
                    <Crosshair className={cn("size-3.5 text-emerald-600", gps === "locating" && "animate-spin")} />
                    {gps === "locating" ? "Getting live location…" : "Use my live location"}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setPicking({ target: "pickup", onMap: true })}>
                    <MapPin className="size-3.5 text-[#E5AA24]" />
                    Pin From on map
                  </Button>
                </div>
              )}
              {pickup && !dest && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => setPicking({ target: "dest", onMap: false })}>
                    <Search className="size-3.5" />
                    Search destination
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setPicking({ target: "dest", onMap: true })}>
                    <MapPin className="size-3.5 text-[#E5AA24]" />
                    Pin To on map
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 border-b border-slate-100 px-4 pb-3 pt-2 lg:pt-4">
                <button onClick={() => setDest(null)} aria-label="Change destination" className="rounded-full p-2 hover:bg-slate-100"><ArrowLeft className="size-5" /></button>
                <button onClick={() => setPicking({ target: "dest", onMap: false })} className="min-w-0 flex-1 text-left">
                  <p className="truncate text-sm font-semibold">{dest.name.replace(/^[^:]+:\s*/, "")}</p>
                  <p className="truncate text-xs text-slate-500">
                    from {pickup.name}
                    {quote
                      ? ` · ${quote.distance_km} km${route?.source === "mapbox" || route?.source === "osrm" ? "" : " (est.)"}${(route?.durationMin ?? quote.estimated_duration_minutes) ? ` · ~${route?.durationMin ?? quote.estimated_duration_minutes} min` : ""}`
                      : route?.distanceKm != null
                        ? ` · ${route.distanceKm} km`
                        : ""}
                  </p>
                </button>
                <span className="shrink-0 rounded-md bg-[#F5F7FB] px-2 py-1 text-[10px] font-semibold text-[#0B1F46]">Max 30 KM</span>
              </div>
              <div className="flex-1 space-y-4 overflow-y-auto p-4">
                <div className="space-y-2" role="radiogroup" aria-label="Choose a ride">
                  {OPTIONS.map((o) => {
                    const q = quotes[o.cat];
                    const sel = cat === o.cat;
                    return (
                      <button key={o.cat} role="radio" aria-checked={sel} onClick={() => { setCat(o.cat); if (o.cat === "bike") setSeats(1); }}
                        className={cn("flex w-full items-center gap-3 rounded-2xl border-2 p-3 text-left transition-colors", sel ? "border-slate-900 bg-slate-50" : "border-transparent hover:bg-slate-50")}>
                        <span className={cn("grid size-12 shrink-0 place-items-center rounded-xl", sel ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700")}><o.icon className="size-6" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold">{o.name}</span>
                          <span className="block truncate text-xs text-slate-500">{o.capacity}</span>
                          {q && <span className={cn("mt-0.5 block text-xs font-medium", q.drivers_nearby ? "text-emerald-700" : "text-amber-700")}>{q.drivers_nearby ? `${q.drivers_nearby} online nearby` : "No riders online nearby"}</span>}
                        </span>
                        <span className="text-right">
                          {quoting && q === undefined ? <Loader2 className="size-4 animate-spin text-slate-400" /> :
                            q ? <><span className="block font-bold">{pkr(q.contribution, { decimals: true })}</span><span className="block text-[11px] text-slate-500">petrol share</span></> : <span className="text-xs text-slate-400">Unavailable</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {cat === "car" && (
                  <div className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3">
                    <span className="text-sm font-medium">Seats</span>
                    <div className="flex items-center gap-3">
                      <button aria-label="Fewer seats" disabled={seats <= 1} onClick={() => setSeats((s) => s - 1)} className="grid size-9 place-items-center rounded-full bg-white shadow-sm disabled:opacity-40"><Minus className="size-4" /></button>
                      <span className="w-4 text-center font-semibold" aria-live="polite">{seats}</span>
                      <button aria-label="More seats" disabled={seats >= option.max} onClick={() => setSeats((s) => s + 1)} className="grid size-9 place-items-center rounded-full bg-white shadow-sm disabled:opacity-40"><Plus className="size-4" /></button>
                    </div>
                  </div>
                )}

                <div className="flex gap-2" role="radiogroup" aria-label="Payment">
                  {methods.includes("cash") && <PayChip on={method === "cash"} onClick={() => setMethod("cash")} icon={Banknote} label="Cash" />}
                  {methods.includes("digital") && <PayChip on={method === "digital"} onClick={() => setMethod("digital")} icon={Smartphone} label={testMode ? "Online (test)" : "Easypaisa / JazzCash"} />}
                </div>

                {showNote ? (
                  <Textarea autoFocus rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Standing at the main gate, blue jacket" aria-label="Note for the rider" />
                ) : (
                  <button onClick={() => setShowNote(true)} className="flex items-center gap-2 text-sm font-medium text-slate-700"><MessageSquare className="size-4" />Add a note for your rider</button>
                )}

                {quote && (
                  <div className="rounded-2xl bg-slate-50 p-3 text-sm">
                    <button onClick={() => setShowFare((s) => !s)} className="flex w-full items-center justify-between font-medium" aria-expanded={showFare}>
                      How is {pkr(quote.contribution, { decimals: true })} calculated? <ChevronDown className={cn("size-4 transition-transform", showFare && "rotate-180")} />
                    </button>
                    {showFare && (
                      <dl className="mt-2 space-y-1 text-slate-600">
                        <Row k="Distance" v={`${quote.distance_km} km${route?.source === "mapbox" || route?.source === "osrm" ? " by road" : " (estimated)"}`} />
                        {(route?.durationMin ?? quote.estimated_duration_minutes) != null && (
                          <Row k="Estimated travel time" v={`~${route?.durationMin ?? quote.estimated_duration_minutes} min`} />
                        )}
                        <Row k="Fuel efficiency" v={`${quote.mileage_kmpl} km/L`} />
                        <Row k="Petrol price" v={`${pkr(quote.petrol_price_pkr)}/L`} />
                        <Row k="Total petrol" v={pkr(quote.total_fuel_cost, { decimals: true })} />
                        <Row k="Shared by" v={`rider + ${cat === "bike" ? 1 : seats} seat(s)`} />
                        <Row k={`Includes ${quote.commission_rate}% URS commission`} v={pkr(quote.commission, { decimals: true })} />
                        <p className="pt-1 text-xs">Cost-sharing for petrol, not a taxi fare. Maximum ride distance: {quote.max_distance_km ?? 30} KM.</p>
                      </dl>
                    )}
                  </div>
                )}
                {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
              </div>
              <div className="border-t border-slate-100 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] lg:pb-4">
                <Button size="lg" className="w-full" disabled={pending || !quote || route?.withinLimit === false} onClick={request}>
                  {pending && <Loader2 className="animate-spin" />}
                  {quote ? `Request ${option.name.replace("URS ", "")} · ${pkr(quote.contribution, { decimals: true })}` : "Request ride"}
                </Button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between gap-3"><dt>{k}</dt><dd className="font-medium text-slate-800">{v}</dd></div>;
}

function PayChip({ on, onClick, icon: Icon, label }: { on: boolean; onClick: () => void; icon: typeof Banknote; label: string }) {
  return (
    <button role="radio" aria-checked={on} onClick={onClick}
      className={cn("flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium", on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700")}>
      <Icon className="size-4" />{label}
    </button>
  );
}

function TripFields({ pickup, dest, gps, onPickup, onDest, onLocate }: { pickup: NamedPlace | null; dest: NamedPlace | null; gps: string; onPickup: () => void; onDest: () => void; onLocate: () => void }) {
  return (
    <div className="relative mt-4 rounded-2xl bg-slate-100 p-1.5">
      <span className="absolute bottom-[34%] left-[22px] top-[34%] w-0.5 bg-slate-300" aria-hidden />
      <div className="flex items-center gap-2 pr-1">
        <button onClick={onPickup} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-white/60">
          <span className="size-2.5 shrink-0 rounded-full bg-emerald-600 ring-4 ring-emerald-600/20" />
          <span className="min-w-0 flex-1 truncate text-sm">{pickup ? pickup.name : gps === "locating" ? <span className="flex items-center gap-2 text-slate-500"><Loader2 className="size-3.5 animate-spin" />Getting live location…</span> : <span className="text-slate-500">From (type or tap Live GPS)</span>}</span>
        </button>
        <button type="button" onClick={onLocate} title="Use live GPS" className="shrink-0 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0B1F46] shadow-2xs hover:bg-emerald-50">
          Live GPS
        </button>
      </div>
      <button onClick={onDest} className="flex w-full items-center gap-3 rounded-xl bg-white px-3 py-3 text-left shadow-sm">
        <span className="size-2.5 shrink-0 bg-slate-900" />
        <span className={cn("min-w-0 flex-1 truncate font-semibold", !dest && "text-slate-500")}>{dest ? dest.name : "To (destination)"}</span>
        <Search className="size-4 text-slate-400" />
      </button>
    </div>
  );
}

function PlaceChooser({ target, presets, gps, onClose, onPick, onMap, onCurrent }: {
  target: "pickup" | "dest"; presets: NamedPlace[]; gps: string; onClose: () => void; onPick: (p: NamedPlace) => void; onMap: () => void; onCurrent: () => void;
}) {
  const [query, setQuery] = useState("");
  const [remote, setRemote] = useState<NamedPlace[]>([]);
  const [geocoder, setGeocoder] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => {
    if (query.trim().length < 3) { setRemote([]); return; }
    const t = setTimeout(async () => {
      const res = await fetch(`/api/route?q=${encodeURIComponent(query)}`);
      if (!res.ok) return;
      const j = (await res.json()) as { results: NamedPlace[]; geocoder: boolean };
      setGeocoder(j.geocoder);
      setRemote(j.results);
    }, 300);
    return () => clearTimeout(t);
  }, [query]);
  const local = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return presets.filter((p) => p.name.toLowerCase().includes(q));
  }, [presets, query]);
  const list = [...local, ...remote].slice(0, 12);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 p-4 pb-2">
        <button onClick={onClose} aria-label="Back" className="rounded-full p-2 hover:bg-slate-100"><ArrowLeft className="size-5" /></button>
        <div className="relative flex-1">
          <span className={cn("absolute left-3.5 top-1/2 size-2.5 -translate-y-1/2", target === "pickup" ? "rounded-full bg-emerald-600" : "bg-slate-900")} />
          <Input ref={inputRef} className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder={target === "pickup" ? "Search pickup" : "Search destination"} aria-label={target === "pickup" ? "Search pickup" : "Search destination"} />
        </div>
      </div>
      <ul className="flex-1 divide-y divide-slate-100 overflow-y-auto px-4 pb-4">
        {target === "pickup" && (
          <li><button onClick={onCurrent} className="flex w-full items-center gap-3 py-3 text-left">
            <span className="grid size-10 place-items-center rounded-full bg-blue-50"><Crosshair className="size-5 text-blue-600" /></span>
            <span><span className="block font-medium">Use my current location</span>{gps === "denied" && <span className="block text-xs text-amber-700">Location permission is off in your browser</span>}</span>
          </button></li>
        )}
        <li><button onClick={onMap} className="flex w-full items-center gap-3 py-3 text-left">
          <span className="grid size-10 place-items-center rounded-full bg-slate-100"><MapPin className="size-5 text-slate-700" /></span>
          <span className="font-medium">Choose on map</span>
        </button></li>
        {list.map((p, i) => {
          const Icon = placeIcon(p);
          return (
            <li key={`${p.name}-${i}`}><button onClick={() => onPick(p)} className="flex w-full items-center gap-3 py-3 text-left">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-slate-100"><Icon className="size-5 text-slate-700" /></span>
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.name.replace(/^[^:]+:\s*/, "")}</span>
                {p.name.includes(":") && <span className="block text-xs text-slate-500">{p.name.split(":")[0]}</span>}</span>
            </button></li>
          );
        })}
        {query.trim().length >= 3 && list.length === 0 && <li className="py-6 text-center text-sm text-slate-500">No matches.{!geocoder && " Address search needs a Mapbox token — choose on the map instead."}</li>}
      </ul>
    </div>
  );
}

function Searching({ live, totalSec, onCancel, onRetry, pending, error }: { live: Live; totalSec: number; onCancel: () => void; onRetry: () => void; pending: boolean; error: string | null }) {
  // null until mounted so server and client render the same markup (no clock-based hydration mismatch).
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const total = Math.max(60, totalSec);
  const left = now === null ? total : Math.max(0, Math.round((new Date(live.expires_at).getTime() - now) / 1000));
  const over = live.status !== "searching" || left === 0;
  return (
    <div className="space-y-4 p-5">
      {!over ? (
        <div className="flex items-center gap-4">
          <span className="relative grid size-14 shrink-0 place-items-center">
            <span className="absolute inset-0 animate-ping-slow rounded-full bg-emerald-500" />
            <span className="relative grid size-14 place-items-center rounded-full bg-emerald-600 text-white"><Bike className="size-6" /></span>
          </span>
          <div>
            <p className="text-lg font-bold">Finding your rider…</p>
            <p className="text-sm text-slate-500">Nearby verified riders can see your request.</p>
          </div>
        </div>
      ) : (
        <div>
          <p className="text-lg font-bold">{live.status === "cancelled" ? "Request cancelled" : "No rider accepted in time"}</p>
          <p className="text-sm text-slate-500">{live.status === "cancelled" ? "Nothing was charged." : "Riders may be busy right now. Try again, or book a scheduled ride."}</p>
        </div>
      )}
      {!over && (
        <div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-slate-900 transition-[width] duration-1000" style={{ width: `${Math.min(100, (left / total) * 100)}%` }} /></div>
          <p className="mt-1 text-right font-mono text-xs text-slate-500">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} left</p>
        </div>
      )}
      <div className="rounded-2xl bg-slate-50 p-3 text-sm">
        <div className="flex items-center gap-3"><span className="size-2.5 rounded-full bg-emerald-600" /><span className="truncate">{live.pickup_name}</span></div>
        <div className="ml-[4px] h-3 w-0.5 bg-slate-300" />
        <div className="flex items-center gap-3"><span className="size-2.5 bg-slate-900" /><span className="truncate font-medium">{live.dropoff_name}</span></div>
        <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-slate-600"><span>{live.seats} seat(s)</span><span className="font-semibold text-slate-900">{pkr(live.quoted_contribution, { decimals: true })}</span></div>
      </div>
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
      {over ? <Button size="lg" className="w-full" onClick={onRetry}>Try again</Button> : <Button size="lg" variant="soft" className="w-full" disabled={pending} onClick={onCancel}>Cancel request</Button>}
      <p className="text-center text-xs text-slate-500">Nothing is charged until your trip is completed.</p>
    </div>
  );
}

"use client";
import { useEffect, useState } from "react";
import { Crosshair, Loader2, MapPin, Navigation, Radio, Search, X } from "lucide-react";
import { MapView, type MapMarker } from "@/components/maps";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { NamedPlace } from "@/lib/types";

export interface RouteSummary {
  distanceKm: number;
  durationMin: number | null;
  source: string;
  geometry: [number, number][] | null;
  withinLimit: boolean;
  maxDistanceKm: number;
  limitMessage: string | null;
}

function PlaceField({
  label,
  placeholder,
  value,
  onChange,
  allowLiveGps = false,
  liveWatching = false,
  onToggleLiveWatch,
  onOpenMap,
  dotClass,
}: {
  label: string;
  placeholder: string;
  value: NamedPlace | null;
  onChange: (p: NamedPlace | null) => void;
  allowLiveGps?: boolean;
  liveWatching?: boolean;
  onToggleLiveWatch?: () => void;
  onOpenMap: () => void;
  dotClass: string;
}) {
  const [query, setQuery] = useState(value?.name ?? "");
  const [results, setResults] = useState<NamedPlace[]>([]);
  const [open, setOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoErr, setGeoErr] = useState<string | null>(null);

  useEffect(() => {
    if (value) {
      setQuery(value.name);
      setOpen(false);
    }
  }, [value]);

  useEffect(() => {
    const clean = query.trim();
    if (value && clean === value.name) {
      setResults([]);
      return;
    }
    if (clean.length < 3) {
      setResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/public/route?q=${encodeURIComponent(clean)}`);
        if (!res.ok) return;
        const json = (await res.json()) as { results?: NamedPlace[] };
        setResults(json.results ?? []);
        setOpen(true);
      } catch {
        // ignore search errors
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [query, value]);

  const useLiveGps = () => {
    setGeoErr(null);
    if (!navigator.geolocation) {
      setGeoErr("Live GPS is not supported in this browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        let resolvedName = `Live GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
        try {
          const res = await fetch(`/api/public/route?lat=${lat}&lng=${lng}`);
          if (res.ok) {
            const j = (await res.json()) as { name?: string };
            if (j.name) resolvedName = j.name;
          }
        } catch {
          // keep coordinate fallback
        }
        setLocating(false);
        onChange({ name: resolvedName, lat, lng });
      },
      (err) => {
        setLocating(false);
        setGeoErr(err.code === 1 ? "Location permission denied. Allow GPS or type/pin on map." : "Unable to get GPS location. Try typing or picking on map.");
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  return (
    <div className="relative space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
        <div className="flex items-center gap-1.5">
          {allowLiveGps && (
            <button
              type="button"
              onClick={useLiveGps}
              disabled={locating}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0B1F46] transition-colors hover:border-[#0B1F46]/40 disabled:opacity-60"
            >
              {locating ? <Loader2 className="size-3 animate-spin" /> : <Crosshair className="size-3 text-emerald-600" />}
              {locating ? "Locating…" : "Live GPS"}
            </button>
          )}
          {allowLiveGps && onToggleLiveWatch && (
            <button
              type="button"
              onClick={onToggleLiveWatch}
              className={cn(
                "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors",
                liveWatching
                  ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-400",
              )}
            >
              <Radio className={cn("size-3", liveWatching && "animate-pulse text-emerald-600")} />
              {liveWatching ? "Live on" : "Live track"}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenMap}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 transition-colors hover:border-slate-400"
          >
            <MapPin className="size-3 text-[#E5AA24]" />
            Map
          </button>
        </div>
      </div>

      <div className="relative">
        <span className={cn("pointer-events-none absolute left-3 top-1/2 size-2.5 -translate-y-1/2", dotClass)} />
        <Input
          value={query}
          onChange={(e) => {
            const v = e.target.value;
            setQuery(v);
            if (value && v !== value.name) onChange(null);
          }}
          onFocus={() => {
            if (results.length > 0) setOpen(true);
          }}
          placeholder={placeholder}
          className="h-10 pl-8 pr-8 text-xs sm:text-sm"
          aria-label={label}
        />
        {query ? (
          <button
            type="button"
            aria-label={`Clear ${label}`}
            onClick={() => {
              setQuery("");
              setResults([]);
              setOpen(false);
              onChange(null);
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
          >
            <X className="size-3.5" />
          </button>
        ) : (
          <Search className="pointer-events-none absolute right-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
        )}
      </div>

      {open && results.length > 0 && (
        <ul className="absolute z-[1200] mt-1 max-h-48 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          {results.map((r, i) => (
            <li key={`${r.name}-${i}`}>
              <button
                type="button"
                onClick={() => {
                  onChange(r);
                  setQuery(r.name);
                  setOpen(false);
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-[#F5F7FB] sm:text-sm"
              >
                <MapPin className="size-3.5 shrink-0 text-slate-400" />
                <span className="truncate">{r.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {geoErr && <p className="text-[11px] text-red-600">{geoErr}</p>}
    </div>
  );
}

export function DistanceRoutePicker({
  from,
  to,
  onFromChange,
  onToChange,
  role = "passenger",
  onRouteChange,
  compact = false,
}: {
  from: NamedPlace | null;
  to: NamedPlace | null;
  onFromChange: (p: NamedPlace | null) => void;
  onToChange: (p: NamedPlace | null) => void;
  role?: "passenger" | "provider";
  onRouteChange?: (r: RouteSummary | null) => void;
  compact?: boolean;
}) {
  const [mapTarget, setMapTarget] = useState<"from" | "to" | null>(null);
  const [showLiveMap, setShowLiveMap] = useState(false);
  const [liveWatch, setLiveWatch] = useState(false);
  const [livePos, setLivePos] = useState<{ lat: number; lng: number } | null>(null);
  const [route, setRoute] = useState<RouteSummary | null>(null);
  const [calculating, setCalculating] = useState(false);

  // Live GPS tracking only runs when the user explicitly toggles it on
  useEffect(() => {
    if (!liveWatch || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      async (pos) => {
        const pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setLivePos(pt);
        setShowLiveMap(true);
        let name = `Live GPS (${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)})`;
        try {
          const res = await fetch(`/api/public/route?lat=${pt.lat}&lng=${pt.lng}`);
          if (res.ok) {
            const j = (await res.json()) as { name?: string };
            if (j.name) name = j.name;
          }
        } catch {
          // ignore
        }
        onFromChange({ name, ...pt });
      },
      () => setLiveWatch(false),
      { enableHighAccuracy: true, maximumAge: 10000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [liveWatch]); // eslint-disable-line react-hooks/exhaustive-deps

  // Distance-to-distance calculation whenever both From and To are selected
  useEffect(() => {
    if (!from || !to) {
      setRoute(null);
      onRouteChange?.(null);
      return;
    }
    let cancelled = false;
    setCalculating(true);
    (async () => {
      try {
        const res = await fetch("/api/public/route", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            points: [
              { lat: from.lat, lng: from.lng },
              { lat: to.lat, lng: to.lng },
            ],
            role,
          }),
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as RouteSummary;
        if (cancelled) return;
        setRoute(data);
        onRouteChange?.(data);
      } finally {
        if (!cancelled) setCalculating(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [from?.lat, from?.lng, to?.lat, to?.lng, role]); // eslint-disable-line react-hooks/exhaustive-deps

  const markers: MapMarker[] = [];
  if (from) markers.push({ ...from, label: `From: ${from.name}`, kind: "pickup" });
  if (to) markers.push({ ...to, label: `To: ${to.name}`, kind: "dropoff" });
  if (livePos) markers.push({ ...livePos, label: "Your live GPS location", kind: "me" });

  return (
    <div className="space-y-2.5">
      <PlaceField
        label="From (Distance start)"
        placeholder="Type pickup area in Quetta or tap Live GPS"
        value={from}
        onChange={onFromChange}
        allowLiveGps
        liveWatching={liveWatch}
        onToggleLiveWatch={() => setLiveWatch((v) => !v)}
        onOpenMap={() => setMapTarget(mapTarget === "from" ? null : "from")}
        dotClass="rounded-full bg-emerald-600"
      />

      <PlaceField
        label="To (Destination)"
        placeholder="Type destination in Quetta or tap Map"
        value={to}
        onChange={onToChange}
        onOpenMap={() => setMapTarget(mapTarget === "to" ? null : "to")}
        dotClass="bg-[#0B1F46]"
      />

      {(from && to) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
          <div className="flex items-center gap-1.5 font-medium text-slate-700">
            {calculating ? (
              <>
                <Loader2 className="size-3.5 animate-spin text-[#0B1F46]" />
                <span>Calculating road distance…</span>
              </>
            ) : route ? (
              <>
                <Navigation className="size-3.5 text-[#E5AA24]" />
                <span className={route.withinLimit ? "font-semibold text-[#0B1F46]" : "font-semibold text-red-700"}>
                  {route.distanceKm} km
                  {route.durationMin ? ` · ~${route.durationMin} min` : ""}
                  {route.withinLimit ? ` (within ${route.maxDistanceKm} KM limit)` : ` — exceeds ${route.maxDistanceKm} KM`}
                </span>
              </>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => setShowLiveMap((v) => !v)}
            className="font-semibold text-[#0B1F46] underline decoration-[#E5AA24] underline-offset-2"
          >
            {showLiveMap ? "Hide map" : "Show live map"}
          </button>
        </div>
      )}

      {route && !route.withinLimit && route.limitMessage && (
        <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700" role="alert">
          {route.limitMessage}
        </p>
      )}

      {(mapTarget || showLiveMap) && (
        <div className="space-y-1.5">
          {mapTarget && (
            <div className="flex items-center justify-between rounded-lg bg-[#0B1F46] px-3 py-1.5 text-xs text-white">
              <span>Tap anywhere on the Quetta map to set {mapTarget === "from" ? "pickup (From)" : "destination (To)"}</span>
              <button type="button" onClick={() => setMapTarget(null)} className="rounded p-0.5 hover:bg-white/15">
                <X className="size-3.5" />
              </button>
            </div>
          )}
          <MapView
            height={compact ? 170 : 210}
            markers={markers}
            path={route?.geometry ?? (from && to ? [[from.lat, from.lng], [to.lat, to.lng]] : undefined)}
            dashed={!route?.geometry}
            showLocate
            onClick={
              mapTarget
                ? async (pt) => {
                    let name = `Pinned (${pt.lat.toFixed(4)}, ${pt.lng.toFixed(4)})`;
                    try {
                      const res = await fetch(`/api/public/route?lat=${pt.lat}&lng=${pt.lng}`);
                      if (res.ok) {
                        const j = (await res.json()) as { name?: string };
                        if (j.name) name = j.name;
                      }
                    } catch {
                      // ignore
                    }
                    const place = { name, ...pt };
                    if (mapTarget === "from") onFromChange(place);
                    else onToChange(place);
                    setMapTarget(null);
                    setShowLiveMap(true);
                  }
                : undefined
            }
          />
        </div>
      )}
    </div>
  );
}

"use client";
import { useEffect, useState } from "react";
import { Crosshair, MapPin, Search } from "lucide-react";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MapView } from "./index";
import type { NamedPlace } from "@/lib/types";

export function LocationPicker({
  label,
  value,
  onChange,
  presets,
  color = "#059669",
}: {
  label: string;
  value: NamedPlace | null;
  onChange: (p: NamedPlace | null) => void;
  presets: NamedPlace[];
  color?: string;
}) {
  const [showMap, setShowMap] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<NamedPlace[]>([]);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (query.trim().length < 3) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      const res = await fetch(`/api/route?q=${encodeURIComponent(query)}`);
      if (!res.ok) return;
      const j = (await res.json()) as { results: NamedPlace[] };
      const local = presets.filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));
      setResults([...local, ...j.results].slice(0, 8));
    }, 320);
    return () => clearTimeout(t);
  }, [query, presets]);

  const useMyLocation = () => {
    setGeoError(null);
    if (!navigator.geolocation) {
      setGeoError("Location is not available on this device.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onChange({
          name: `Current location (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      (err) => {
        setLocating(false);
        setGeoError(
          err.code === 1
            ? "Location permission denied. Allow GPS access in your browser or choose a point on the Quetta map."
            : "Could not obtain GPS fix. Pick a location on the map or choose from presets.",
        );
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-[#0B1F46]">{label}</p>
      {value ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm">
          <span className="flex min-w-0 items-center gap-2">
            <MapPin className="size-4 shrink-0 text-emerald-700" />
            <span className="truncate font-medium text-slate-900">{value.name}</span>
          </span>
          <button type="button" className="shrink-0 text-xs font-semibold text-emerald-800 hover:underline" onClick={() => onChange(null)}>
            Change
          </button>
        </div>
      ) : (
        <>
          {presets.length > 0 && (
            <Select
              value=""
              onChange={(e) => {
                const p = presets[Number(e.target.value)];
                if (p) onChange(p);
              }}
              aria-label={`${label} presets`}
            >
              <option value="">Choose a Quetta campus, saved or popular place…</option>
              {presets.map((p, i) => (
                <option key={`${p.name}-${i}`} value={i}>
                  {p.name}
                </option>
              ))}
            </Select>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 size-4 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search an area or road in Quetta (e.g. Sariab, Jinnah Town, Airport Rd)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={`Search ${label}`}
            />
            {results.length > 0 && (
              <ul className="absolute z-[1000] mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                {results.map((r, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      className="w-full px-3 py-2 text-left text-sm hover:bg-[#F5F7FB]"
                      onClick={() => {
                        onChange(r);
                        setQuery("");
                        setResults([]);
                      }}
                    >
                      {r.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" disabled={locating} onClick={useMyLocation}>
              <Crosshair className={locating ? "animate-spin" : undefined} />
              {locating ? "Locating…" : "Use my location"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setShowMap((s) => !s)}>
              <MapPin />
              {showMap ? "Hide Quetta map" : "Pick on Quetta map"}
            </Button>
          </div>
          {geoError && <p className="text-xs text-red-600">{geoError}</p>}
          {showMap && (
            <MapView
              height={240}
              showLocate
              markers={presets.slice(0, 20).map((p) => ({ ...p, label: p.name, color: "#0B1F46" }))}
              onClick={(p) => {
                onChange({ name: `Quetta Pin (${p.lat.toFixed(4)}, ${p.lng.toFixed(4)})`, ...p });
                setShowMap(false);
              }}
            />
          )}
        </>
      )}
      {value && showMap && <MapView height={200} markers={[{ ...value, label: value.name, color }]} />}
    </div>
  );
}

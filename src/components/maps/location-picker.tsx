"use client";
import { useEffect, useState } from "react";
import { Crosshair, MapPin, Search } from "lucide-react";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MapView } from "./index";
import type { NamedPlace } from "@/lib/types";

export function LocationPicker({ label, value, onChange, presets, color = "#059669" }: {
  label: string; value: NamedPlace | null; onChange: (p: NamedPlace | null) => void; presets: NamedPlace[]; color?: string;
}) {
  const [showMap, setShowMap] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<NamedPlace[]>([]);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [geocoder, setGeocoder] = useState(true);

  useEffect(() => {
    if (query.trim().length < 3) return setResults([]);
    const t = setTimeout(async () => {
      const res = await fetch(`/api/route?q=${encodeURIComponent(query)}`);
      if (!res.ok) return;
      const j = (await res.json()) as { results: NamedPlace[]; geocoder: boolean };
      setGeocoder(j.geocoder);
      const local = presets.filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));
      setResults([...local, ...j.results].slice(0, 8));
    }, 350);
    return () => clearTimeout(t);
  }, [query, presets]);

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-slate-700">{label}</p>
      {value ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm">
          <span className="flex min-w-0 items-center gap-2"><MapPin className="size-4 shrink-0 text-emerald-700" /><span className="truncate">{value.name}</span></span>
          <button type="button" className="text-xs font-semibold text-emerald-800" onClick={() => onChange(null)}>Change</button>
        </div>
      ) : (
        <>
          {presets.length > 0 && (
            <Select value="" onChange={(e) => { const p = presets[Number(e.target.value)]; if (p) onChange(p); }} aria-label={`${label} presets`}>
              <option value="">Choose a campus, saved or popular place…</option>
              {presets.map((p, i) => <option key={`${p.name}-${i}`} value={i}>{p.name}</option>)}
            </Select>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 size-4 text-slate-400" />
            <Input className="pl-9" placeholder={geocoder ? "Search an address or area" : "Search presets (address search needs a Mapbox token)"} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={`Search ${label}`} />
            {results.length > 0 && (
              <ul className="absolute z-[1000] mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                {results.map((r, i) => (
                  <li key={i}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => { onChange(r); setQuery(""); setResults([]); }}>{r.name}</button></li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => {
              setGeoError(null);
              if (!navigator.geolocation) return setGeoError("Location is not available on this device");
              navigator.geolocation.getCurrentPosition(
                (pos) => onChange({ name: `Current location (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`, lat: pos.coords.latitude, lng: pos.coords.longitude }),
                () => setGeoError("Location permission denied"),
                { enableHighAccuracy: true, timeout: 10000 },
              );
            }}><Crosshair />Use my location</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setShowMap((s) => !s)}><MapPin />{showMap ? "Hide map" : "Pick on map"}</Button>
          </div>
          {geoError && <p className="text-xs text-red-600">{geoError}</p>}
          {showMap && (
            <MapView height={240} markers={presets.slice(0, 20).map((p) => ({ ...p, label: p.name, color: "#94a3b8" }))}
              onClick={(p) => { onChange({ name: `Pinned point (${p.lat.toFixed(4)}, ${p.lng.toFixed(4)})`, ...p }); setShowMap(false); }} />
          )}
        </>
      )}
      {value && showMap && <MapView height={200} markers={[{ ...value, label: value.name, color }]} />}
    </div>
  );
}

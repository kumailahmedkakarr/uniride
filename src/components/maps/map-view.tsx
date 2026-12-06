"use client";
import "leaflet/dist/leaflet.css";
import { Circle, CircleMarker, MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { divIcon } from "leaflet";
import { Crosshair } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { QUETTA_CENTER } from "@/lib/maps/quetta";

/**
 * kind: "pickup" (green dot), "dropoff" (navy/gold flag square), "vehicle" (rider badge),
 * "me" (blue location dot), or "point" (plain coloured dot, default).
 */
export interface MapMarker {
  lat: number;
  lng: number;
  label: string;
  color?: string;
  kind?: "pickup" | "dropoff" | "vehicle" | "me" | "point";
}

export interface MapCircle {
  lat: number;
  lng: number;
  radiusMeters: number;
  color?: string;
}

export interface MapRouteLine {
  positions: [number, number][];
  color?: string;
  dashed?: boolean;
  weight?: number;
}

const ICON_HTML: Record<string, string> = {
  pickup: '<span style="display:block;width:18px;height:18px;border-radius:50%;background:#059669;border:4px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.35)"></span>',
  dropoff: '<span style="display:block;width:16px;height:16px;background:#0B1F46;border:3px solid #E5AA24;box-shadow:0 1px 6px rgba(0,0,0,.35)"></span>',
  me: '<span style="display:block;width:16px;height:16px;border-radius:50%;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,.22)"></span>',
  vehicle: '<span style="display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:#0B1F46;border:3px solid #E5AA24;box-shadow:0 2px 10px rgba(11,31,70,.45)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#E5AA24" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6h2l3 7.5M5.5 17.5 9 10h6l3.5 7.5M9 10l-1-3H6"/></svg></span>',
};
const SIZES: Record<string, number> = { pickup: 18, dropoff: 16, me: 16, vehicle: 32 };

function ClickHandler({ onClick }: { onClick?: (p: { lat: number; lng: number }) => void }) {
  useMapEvents({ click: (e) => onClick?.({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

function FitBounds({ points, padding }: { points: [number, number][]; padding: [number, number, number, number] }) {
  const map = useMap();
  useEffect(() => {
    const [top, right, bottom, left] = padding;
    const opts = { paddingTopLeft: [left, top] as [number, number], paddingBottomRight: [right, bottom] as [number, number], maxZoom: 15 };
    if (points.length >= 2) map.fitBounds(points, opts);
    else if (points.length === 1) map.fitBounds([points[0], points[0]], opts);
  }, [map, JSON.stringify(points), JSON.stringify(padding)]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = map.getContainer();
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(el);
    return () => ro.disconnect();
  }, [map]);
  return null;
}

function CenterOnUser({ point }: { point: { lat: number; lng: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (point) map.flyTo([point.lat, point.lng], 14, { duration: 0.7 });
  }, [map, point]);
  return null;
}

/** OpenStreetMap tiles by default (centered on Quetta); set NEXT_PUBLIC_MAP_TILE_URL for custom tile styles. */
export default function MapView({
  markers = [],
  path,
  extraPaths = [],
  circle,
  onClick,
  height = 260,
  center = QUETTA_CENTER,
  bare = false,
  fitPadding = [30, 30, 30, 30],
  dashed = false,
  showLocate = false,
}: {
  markers?: MapMarker[];
  path?: [number, number][];
  extraPaths?: MapRouteLine[];
  circle?: MapCircle;
  onClick?: (p: { lat: number; lng: number }) => void;
  height?: number | string;
  center?: { lat: number; lng: number };
  bare?: boolean;
  fitPadding?: [number, number, number, number];
  dashed?: boolean;
  showLocate?: boolean;
}) {
  const tile = process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
  const [myPos, setMyPos] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);

  const allMarkers = useMemo(
    () => (myPos && !markers.some((m) => m.kind === "me") ? [...markers, { lat: myPos.lat, lng: myPos.lng, label: "Your current GPS location", kind: "me" as const }] : markers),
    [markers, myPos],
  );

  const pts: [number, number][] = [
    ...allMarkers.map((m) => [m.lat, m.lng] as [number, number]),
    ...(path ?? []),
    ...extraPaths.flatMap((ep) => ep.positions),
  ];

  const icons = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(ICON_HTML).map(([k, html]) => [
          k,
          divIcon({ html, className: "", iconSize: [SIZES[k], SIZES[k]], iconAnchor: [SIZES[k] / 2, SIZES[k] / 2] }),
        ]),
      ),
    [],
  );

  const requestMyGps = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMyPos({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div style={{ height }} className={bare ? "relative overflow-hidden" : "relative overflow-hidden rounded-xl ring-1 ring-slate-200"}>
      <MapContainer center={[center.lat, center.lng]} zoom={12} style={{ height: "100%", width: "100%" }} scrollWheelZoom={bare} zoomControl={!bare}>
        <TileLayer url={tile} attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' />
        {circle && (
          <Circle
            center={[circle.lat, circle.lng]}
            radius={circle.radiusMeters}
            pathOptions={{ color: circle.color ?? "#0B1F46", weight: 2, dashArray: "6 6", fillColor: "#E5AA24", fillOpacity: 0.05 }}
          />
        )}
        {extraPaths.map(
          (ep, idx) =>
            ep.positions.length > 1 && (
              <Polyline
                key={`extra-${idx}`}
                positions={ep.positions}
                pathOptions={{
                  color: ep.color ?? "#0B1F46",
                  weight: ep.weight ?? 3,
                  opacity: 0.72,
                  dashArray: ep.dashed ? "4 6" : undefined,
                  lineCap: "round",
                }}
              />
            ),
        )}
        {path && path.length > 1 && (
          <Polyline
            positions={path}
            pathOptions={{ color: "#0B1F46", weight: 4.5, opacity: 0.88, dashArray: dashed ? "3 8" : undefined, lineCap: "round" }}
          />
        )}
        {allMarkers.map((m, i) =>
          m.kind && m.kind !== "point" ? (
            <Marker key={i} position={[m.lat, m.lng]} icon={icons[m.kind]}>
              <Tooltip>{m.label}</Tooltip>
            </Marker>
          ) : (
            <CircleMarker key={i} center={[m.lat, m.lng]} radius={8} pathOptions={{ color: "white", weight: 2, fillColor: m.color ?? "#0B1F46", fillOpacity: 1 }}>
              <Tooltip>{m.label}</Tooltip>
            </CircleMarker>
          ),
        )}
        <ClickHandler onClick={onClick} />
        <FitBounds points={pts} padding={fitPadding} />
        <CenterOnUser point={myPos} />
      </MapContainer>
      {showLocate && (
        <button
          type="button"
          onClick={requestMyGps}
          title="Center map on my current GPS location"
          aria-label="Center map on my current GPS location"
          className="absolute bottom-3 right-3 z-[900] grid size-9 place-items-center rounded-lg border border-slate-200 bg-white text-[#0B1F46] shadow-md transition-colors hover:bg-[#F5F7FB]"
        >
          <Crosshair className={locating ? "size-4 animate-spin text-[#E5AA24]" : "size-4"} />
        </button>
      )}
    </div>
  );
}

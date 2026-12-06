"use client";
import "leaflet/dist/leaflet.css";
import { MapContainer, TileLayer, CircleMarker, Marker, Polyline, Tooltip, useMapEvents, useMap } from "react-leaflet";
import { divIcon } from "leaflet";
import { useEffect, useMemo } from "react";

/**
 * kind: "pickup" (green dot), "dropoff" (black square), "vehicle" (rider, dark
 * badge), "me" (blue location dot), or "point" (plain coloured dot, default).
 */
export interface MapMarker { lat: number; lng: number; label: string; color?: string; kind?: "pickup" | "dropoff" | "vehicle" | "me" | "point" }

const ICON_HTML: Record<string, string> = {
  pickup: '<span style="display:block;width:18px;height:18px;border-radius:50%;background:#059669;border:4px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.35)"></span>',
  dropoff: '<span style="display:block;width:16px;height:16px;background:#0f172a;border:4px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.35)"></span>',
  me: '<span style="display:block;width:16px;height:16px;border-radius:50%;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,.2)"></span>',
  vehicle: '<span style="display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#0f172a;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.4)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6h2l3 7.5M5.5 17.5 9 10h6l3.5 7.5M9 10l-1-3H6"/></svg></span>',
};
const SIZES: Record<string, number> = { pickup: 18, dropoff: 16, me: 16, vehicle: 30 };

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
    else if (points.length === 1) map.fitBounds([points[0], points[0]], opts); // honours padding, unlike setView
  }, [map, JSON.stringify(points), JSON.stringify(padding)]); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaflet measures its box once; re-measure when the container is resized (bottom sheets, rotation).
  useEffect(() => {
    const el = map.getContainer();
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(el);
    return () => ro.disconnect();
  }, [map]);
  return null;
}

/** OpenStreetMap tiles by default; set NEXT_PUBLIC_MAP_TILE_URL (e.g. Mapbox styles) for production volume. */
export default function MapView({ markers = [], path, onClick, height = 260, center = { lat: 30.2, lng: 66.98 }, bare = false, fitPadding = [30, 30, 30, 30], dashed = false }: {
  markers?: MapMarker[]; path?: [number, number][]; onClick?: (p: { lat: number; lng: number }) => void; height?: number | string;
  center?: { lat: number; lng: number }; bare?: boolean; fitPadding?: [number, number, number, number]; dashed?: boolean;
}) {
  const tile = process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
  const pts = [...markers.map((m) => [m.lat, m.lng] as [number, number]), ...(path ?? [])];
  const icons = useMemo(() => Object.fromEntries(Object.entries(ICON_HTML).map(([k, html]) => [k, divIcon({ html, className: "", iconSize: [SIZES[k], SIZES[k]], iconAnchor: [SIZES[k] / 2, SIZES[k] / 2] })])), []);
  return (
    <div style={{ height }} className={bare ? "overflow-hidden" : "overflow-hidden rounded-xl ring-1 ring-slate-200"}>
      <MapContainer center={[center.lat, center.lng]} zoom={13} style={{ height: "100%", width: "100%" }} scrollWheelZoom={bare} zoomControl={!bare}>
        <TileLayer url={tile} attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' />
        {path && path.length > 1 && <Polyline positions={path} pathOptions={{ color: "#0f172a", weight: 4, opacity: 0.8, dashArray: dashed ? "2 8" : undefined, lineCap: "round" }} />}
        {markers.map((m, i) =>
          m.kind && m.kind !== "point" ? (
            <Marker key={i} position={[m.lat, m.lng]} icon={icons[m.kind]}><Tooltip>{m.label}</Tooltip></Marker>
          ) : (
            <CircleMarker key={i} center={[m.lat, m.lng]} radius={8} pathOptions={{ color: "white", weight: 2, fillColor: m.color ?? "#0f172a", fillOpacity: 1 }}>
              <Tooltip>{m.label}</Tooltip>
            </CircleMarker>
          ),
        )}
        <ClickHandler onClick={onClick} />
        <FitBounds points={pts} padding={fitPadding} />
      </MapContainer>
    </div>
  );
}

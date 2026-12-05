"use client";
import "leaflet/dist/leaflet.css";
import { MapContainer, TileLayer, CircleMarker, Polyline, Tooltip, useMapEvents, useMap } from "react-leaflet";
import { useEffect } from "react";

export interface MapMarker { lat: number; lng: number; label: string; color?: string }

function ClickHandler({ onClick }: { onClick?: (p: { lat: number; lng: number }) => void }) {
  useMapEvents({ click: (e) => onClick?.({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length >= 2) map.fitBounds(points, { padding: [30, 30], maxZoom: 15 });
    else if (points.length === 1) map.setView(points[0], 14);
  }, [map, JSON.stringify(points)]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** OpenStreetMap tiles by default; set NEXT_PUBLIC_MAP_TILE_URL (e.g. Mapbox styles) for production volume. */
export default function MapView({ markers = [], path, onClick, height = 260, center = { lat: 30.2, lng: 66.98 } }: {
  markers?: MapMarker[]; path?: [number, number][]; onClick?: (p: { lat: number; lng: number }) => void; height?: number; center?: { lat: number; lng: number };
}) {
  const tile = process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
  const pts = [...markers.map((m) => [m.lat, m.lng] as [number, number]), ...(path ?? [])];
  return (
    <div style={{ height }} className="overflow-hidden rounded-xl ring-1 ring-slate-200">
      <MapContainer center={[center.lat, center.lng]} zoom={12} style={{ height: "100%", width: "100%" }} scrollWheelZoom={false}>
        <TileLayer url={tile} attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' />
        {path && path.length > 1 && <Polyline positions={path} pathOptions={{ color: "#059669", weight: 4 }} />}
        {markers.map((m, i) => (
          <CircleMarker key={i} center={[m.lat, m.lng]} radius={8} pathOptions={{ color: "white", weight: 2, fillColor: m.color ?? "#0f172a", fillOpacity: 1 }}>
            <Tooltip>{m.label}</Tooltip>
          </CircleMarker>
        ))}
        <ClickHandler onClick={onClick} />
        <FitBounds points={pts} />
      </MapContainer>
    </div>
  );
}

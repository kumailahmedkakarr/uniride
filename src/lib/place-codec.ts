import type { NamedPlace } from "@/lib/types";

/** URL-safe "lat,lng,name" encoding shared by server pages and client forms. */
export const encodePlace = (p?: NamedPlace | null) => (p ? `${p.lat.toFixed(6)},${p.lng.toFixed(6)},${p.name}` : "");

export function decodePlace(v?: string): NamedPlace | undefined {
  if (!v) return undefined;
  const [lat, lng, ...rest] = v.split(",");
  const p = { lat: Number(lat), lng: Number(lng), name: rest.join(",").slice(0, 120) };
  return Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 ? p : undefined;
}

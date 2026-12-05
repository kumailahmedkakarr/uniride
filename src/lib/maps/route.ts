import "server-only";
import type { LatLng } from "@/lib/types";

export interface RouteResult {
  distanceKm: number | null;
  durationMin: number | null;
  source: "mapbox" | "estimated";
  geometry: [number, number][] | null; // [lat, lng]
}

/**
 * Road distance via Mapbox Directions when MAPBOX_ACCESS_TOKEN is set.
 * Otherwise returns null distance and the database estimates it
 * (straight line × fuel.road_factor), labelled "estimated" in the UI.
 * The database also clamps any distance to max_route_factor × straight line.
 */
export async function getRoute(points: LatLng[]): Promise<RouteResult> {
  const token = process.env.MAPBOX_ACCESS_TOKEN;
  if (!token || points.length < 2) return { distanceKm: null, durationMin: null, source: "estimated", geometry: null };
  const coords = points.map((p) => `${p.lng},${p.lat}`).join(";");
  try {
    const res = await fetch(
      `https://api.mapbox.com/directions/v5/mapbox/driving/${coords}?geometries=geojson&overview=simplified&access_token=${token}`,
      { next: { revalidate: 3600 } },
    );
    if (!res.ok) throw new Error(`Mapbox ${res.status}`);
    const json = (await res.json()) as { routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] };
    const r = json.routes?.[0];
    if (!r) throw new Error("No route");
    return {
      distanceKm: Math.round(r.distance / 10) / 100,
      durationMin: Math.round(r.duration / 60),
      source: "mapbox",
      geometry: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    };
  } catch {
    return { distanceKm: null, durationMin: null, source: "estimated", geometry: null };
  }
}

export async function geocode(query: string, near?: LatLng): Promise<{ name: string; lat: number; lng: number }[]> {
  const token = process.env.MAPBOX_ACCESS_TOKEN;
  if (!token || query.trim().length < 3) return [];
  const params = new URLSearchParams({ access_token: token, country: "pk", limit: "5", autocomplete: "true" });
  if (near) params.set("proximity", `${near.lng},${near.lat}`);
  const res = await fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json?${params}`);
  if (!res.ok) return [];
  const json = (await res.json()) as { features?: { place_name: string; center: [number, number] }[] };
  return (json.features ?? []).map((f) => ({ name: f.place_name, lat: f.center[1], lng: f.center[0] }));
}

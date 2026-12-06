import "server-only";
import type { LatLng } from "@/lib/types";
import { haversineKm } from "@/lib/fare";
import { QUETTA_BOUNDING_BOX, QUETTA_CENTER } from "@/lib/maps/quetta";

export interface RouteResult {
  distanceKm: number | null;
  durationMin: number | null;
  source: "mapbox" | "osrm" | "estimated";
  geometry: [number, number][] | null; // [lat, lng]
}

function fallbackEstimatedRoute(points: LatLng[]): RouteResult {
  if (points.length < 2) {
    return { distanceKm: null, durationMin: null, source: "estimated", geometry: null };
  }
  let straight = 0;
  for (let i = 0; i < points.length - 1; i++) {
    straight += haversineKm(points[i], points[i + 1]);
  }
  const distanceKm = Math.round(straight * 1.3 * 100) / 100;
  const durationMin = Math.max(3, Math.round((distanceKm / 28) * 60));
  return {
    distanceKm,
    durationMin,
    source: "estimated",
    geometry: points.map((p) => [p.lat, p.lng]),
  };
}

/**
 * Driving route distance & polyline.
 * 1) Mapbox Directions API (`mapbox/driving`) when MAPBOX_ACCESS_TOKEN is configured.
 * 2) OSRM public driving router when MAPBOX_ACCESS_TOKEN is absent (never straight-line as final when road API responds).
 * 3) Estimated road-factor fallback only if both routing providers are unreachable.
 */
export async function getRoute(points: LatLng[]): Promise<RouteResult> {
  if (points.length < 2) {
    return { distanceKm: null, durationMin: null, source: "estimated", geometry: null };
  }
  const coords = points.map((p) => `${p.lng},${p.lat}`).join(";");
  const token = process.env.MAPBOX_ACCESS_TOKEN;

  if (token) {
    try {
      const res = await fetch(
        `https://api.mapbox.com/directions/v5/mapbox/driving/${coords}?geometries=geojson&overview=full&access_token=${token}`,
        { next: { revalidate: 1800 }, signal: AbortSignal.timeout(8000) },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[];
        };
        const r = json.routes?.[0];
        if (r && Number.isFinite(r.distance)) {
          return {
            distanceKm: Math.round(r.distance / 10) / 100,
            durationMin: Math.max(1, Math.round(r.duration / 60)),
            source: "mapbox",
            geometry: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
          };
        }
      }
    } catch {
      // fall through to OSRM driving router
    }
  }

  try {
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`,
      { next: { revalidate: 1800 }, signal: AbortSignal.timeout(7000) },
    );
    if (res.ok) {
      const json = (await res.json()) as {
        code?: string;
        routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[];
      };
      const r = json.routes?.[0];
      if (json.code === "Ok" && r && Number.isFinite(r.distance)) {
        return {
          distanceKm: Math.round(r.distance / 10) / 100,
          durationMin: Math.max(1, Math.round(r.duration / 60)),
          source: "osrm",
          geometry: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
        };
      }
    }
  } catch {
    // fall through to estimated road fallback
  }

  return fallbackEstimatedRoute(points);
}

const QUETTA_LOCAL_PLACES: { name: string; lat: number; lng: number }[] = [
  { name: "BUITEMS Takatu Campus, Quetta", lat: 30.2698, lng: 67.0537 },
  { name: "BUITEMS City Campus, Quetta", lat: 30.1932, lng: 67.0011 },
  { name: "Sariab Road, Quetta", lat: 30.1516, lng: 66.9968 },
  { name: "Jinnah Town, Quetta", lat: 30.2054, lng: 66.9821 },
  { name: "Airport Road, Quetta", lat: 30.2422, lng: 66.9428 },
  { name: "Brewery Road, Quetta", lat: 30.1755, lng: 66.9562 },
  { name: "Satellite Town, Quetta", lat: 30.1652, lng: 67.0221 },
  { name: "Zarghoon Road, Quetta", lat: 30.1951, lng: 67.0185 },
  { name: "Chiltan Housing Scheme, Quetta", lat: 30.1583, lng: 66.9684 },
  { name: "Model Town, Quetta", lat: 30.1889, lng: 67.0273 },
  { name: "Hanna Lake Road, Quetta", lat: 30.2485, lng: 67.0921 },
  { name: "Samungli Road, Quetta", lat: 30.2145, lng: 66.9569 },
];

/**
 * Search places within Quetta, Balochistan, Pakistan.
 * Uses Mapbox Geocoding when configured, otherwise Nominatim Quetta-bounded search,
 * falling back to known Quetta coordinates when external geocoders are unreachable.
 */
export async function geocode(
  query: string,
  near: LatLng = QUETTA_CENTER,
): Promise<{ name: string; lat: number; lng: number }[]> {
  const clean = query.trim();
  if (clean.length < 3) return [];
  const token = process.env.MAPBOX_ACCESS_TOKEN;

  if (token) {
    try {
      const params = new URLSearchParams({
        access_token: token,
        country: "pk",
        limit: "6",
        autocomplete: "true",
        proximity: `${near.lng},${near.lat}`,
        bbox: `${QUETTA_BOUNDING_BOX.minLng},${QUETTA_BOUNDING_BOX.minLat},${QUETTA_BOUNDING_BOX.maxLng},${QUETTA_BOUNDING_BOX.maxLat}`,
      });
      const res = await fetch(
        `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(clean)}.json?${params}`,
        { signal: AbortSignal.timeout(6000) },
      );
      if (res.ok) {
        const json = (await res.json()) as { features?: { place_name: string; center: [number, number] }[] };
        const hits = (json.features ?? []).map((f) => ({ name: f.place_name, lat: f.center[1], lng: f.center[0] }));
        if (hits.length > 0) return hits;
      }
    } catch {
      // fall through to Nominatim Quetta search
    }
  }

  try {
    const q = /quetta/i.test(clean) ? clean : `${clean}, Quetta`;
    const params = new URLSearchParams({
      q,
      format: "jsonv2",
      addressdetails: "1",
      limit: "6",
      countrycodes: "pk",
      viewbox: `${QUETTA_BOUNDING_BOX.minLng},${QUETTA_BOUNDING_BOX.maxLat},${QUETTA_BOUNDING_BOX.maxLng},${QUETTA_BOUNDING_BOX.minLat}`,
      bounded: "1",
    });
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
      headers: { "User-Agent": "UniversityRideSharing-Quetta/1.0" },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const items = (await res.json()) as { display_name: string; lat: string; lon: string }[];
      const hits = items.map((item) => ({
        name: item.display_name.split(",").slice(0, 3).join(", "),
        lat: Number(item.lat),
        lng: Number(item.lon),
      }));
      if (hits.length > 0) return hits;
    }
  } catch {
    // fall through to local Quetta lookup
  }

  const lower = clean.toLowerCase();
  return QUETTA_LOCAL_PLACES.filter((p) => p.name.toLowerCase().includes(lower)).slice(0, 6);
}

/**
 * Reverse-geocodes GPS coordinates into a human-readable Quetta area name.
 */
export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const token = process.env.MAPBOX_ACCESS_TOKEN;
  if (token) {
    try {
      const res = await fetch(
        `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?limit=1&access_token=${token}`,
        { signal: AbortSignal.timeout(5000) },
      );
      if (res.ok) {
        const json = (await res.json()) as { features?: { place_name: string }[] };
        const name = json.features?.[0]?.place_name;
        if (name) return name.split(",").slice(0, 2).join(", ");
      }
    } catch {
      // fall through
    }
  }

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=jsonv2`,
      { headers: { "User-Agent": "UniversityRideSharing-Quetta/1.0" }, signal: AbortSignal.timeout(5000) },
    );
    if (res.ok) {
      const json = (await res.json()) as { display_name?: string };
      if (json.display_name) return json.display_name.split(",").slice(0, 2).join(", ");
    }
  } catch {
    // fall through
  }

  return `Live GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
}


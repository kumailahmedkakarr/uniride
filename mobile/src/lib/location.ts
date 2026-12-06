import * as Location from "expo-location";
import { WEB_URL, supabase } from "./supabase";

export type Place = { name: string; lat: number; lng: number };

export const QUETTA_CENTER = { lat: 30.1798, lng: 66.975 };
export const MAX_RIDE_DISTANCE_KM = 30;

export const RIDER_DISTANCE_LIMIT_ERROR =
  "Sorry! University Ride Sharing currently supports rides within 30 KM only. Please select a destination within the supported distance.";

export const PASSENGER_DISTANCE_LIMIT_ERROR =
  "Your selected journey exceeds our 30 KM ride limit. Please choose a closer destination.";

/** Real device location only — never simulated. Returns null if permission is refused. */
export async function currentPlace(): Promise<Place | null> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== "granted") return null;
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  const { latitude: lat, longitude: lng } = pos.coords;
  let name = `My location (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
  try {
    const [a] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
    const label = [a?.name, a?.street, a?.district ?? a?.city].filter(Boolean).join(", ");
    if (label) name = label;
  } catch {
    /* keep coordinate label */
  }
  return { name: name.slice(0, 150), lat, lng };
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371.0088,
    r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function estimateRoadDistanceKm(points: { lat: number; lng: number }[]): number {
  let straight = 0;
  for (let i = 0; i < points.length - 1; i++) straight += haversineKm(points[i], points[i + 1]);
  return Math.round(straight * 1.3 * 100) / 100;
}

export function estimateLiveArrival(current: { lat: number; lng: number }, target: { lat: number; lng: number }, speedMps?: number | null) {
  const remainingKm = Math.round(haversineKm(current, target) * 1.25 * 100) / 100;
  const speedKmh = speedMps && speedMps > 2 ? Math.min(70, Math.max(12, speedMps * 3.6)) : 28;
  const etaMinutes = remainingKm < 0.15 ? 1 : Math.max(1, Math.round((remainingKm / speedKmh) * 60));
  return { remainingKm, etaMinutes };
}

export interface MobileRouteResult {
  distanceKm: number;
  durationMin: number;
  source: "mapbox" | "osrm" | "estimated";
  geometry: [number, number][] | null;
  withinLimit: boolean;
  limitMessage: string | null;
}

/** Calculates driving route via URS web /api/route when configured, otherwise falls back cleanly to estimated road KM. */
export async function fetchDrivingRoute(
  points: { lat: number; lng: number }[],
  role: "passenger" | "provider" = "passenger",
): Promise<MobileRouteResult> {
  const estKm = estimateRoadDistanceKm(points);
  const estDur = Math.max(3, Math.round((estKm / 28) * 60));
  if (WEB_URL) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const res = await fetch(`${WEB_URL}/api/route`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ points, role, context: "instant_quote" }),
      });
      if (res.ok) {
        const j = (await res.json()) as {
          distanceKm?: number | null;
          durationMin?: number | null;
          source?: string;
          geometry?: [number, number][] | null;
          withinLimit?: boolean;
          limitMessage?: string | null;
        };
        const d = j.distanceKm ?? estKm;
        const ok = j.withinLimit ?? d <= MAX_RIDE_DISTANCE_KM;
        return {
          distanceKm: d,
          durationMin: j.durationMin ?? Math.max(3, Math.round((d / 28) * 60)),
          source: j.source === "mapbox" ? "mapbox" : j.source === "osrm" ? "osrm" : "estimated",
          geometry: j.geometry ?? null,
          withinLimit: ok,
          limitMessage: ok ? null : (j.limitMessage ?? (role === "provider" ? RIDER_DISTANCE_LIMIT_ERROR : PASSENGER_DISTANCE_LIMIT_ERROR)),
        };
      }
    } catch {
      /* fall back below */
    }
  }
  const withinLimit = estKm <= MAX_RIDE_DISTANCE_KM;
  return {
    distanceKm: estKm,
    durationMin: estDur,
    source: "estimated",
    geometry: null,
    withinLimit,
    limitMessage: withinLimit ? null : role === "provider" ? RIDER_DISTANCE_LIMIT_ERROR : PASSENGER_DISTANCE_LIMIT_ERROR,
  };
}

import { haversineKm } from "@/lib/fare";
import type { LatLng } from "@/lib/types";

export const DEFAULT_MAX_RIDE_DISTANCE_KM = 30;

export const QUETTA_CENTER: LatLng = { lat: 30.1798, lng: 66.975 };

export const QUETTA_BOUNDING_BOX = {
  minLat: 29.95,
  maxLat: 30.45,
  minLng: 66.7,
  maxLng: 67.25,
} as const;

export const RIDER_DISTANCE_LIMIT_ERROR =
  "Sorry! University Ride Sharing currently supports rides within 30 KM only. Please select a destination within the supported distance.";

export const PASSENGER_DISTANCE_LIMIT_ERROR =
  "Your selected journey exceeds our 30 KM ride limit. Please choose a closer destination.";

export function distanceLimitMessage(role: "provider" | "passenger", maxKm: number = DEFAULT_MAX_RIDE_DISTANCE_KM): string {
  const formatted = Number.isInteger(maxKm) ? String(maxKm) : maxKm.toFixed(1).replace(/\.0$/, "");
  if (role === "provider") {
    return maxKm === 30
      ? RIDER_DISTANCE_LIMIT_ERROR
      : `Sorry! University Ride Sharing currently supports rides within ${formatted} KM only. Please select a destination within the supported distance.`;
  }
  return maxKm === 30
    ? PASSENGER_DISTANCE_LIMIT_ERROR
    : `Your selected journey exceeds our ${formatted} KM ride limit. Please choose a closer destination.`;
}

export function isWithinQuettaArea(point: LatLng, radiusKm: number = 45): boolean {
  return haversineKm(QUETTA_CENTER, point) <= radiusKm;
}

export interface DistanceValidationOutcome {
  allowed: boolean;
  distanceKm: number;
  maxAllowedKm: number;
  message: string | null;
}

/**
 * Pure business-rule evaluator for ride distance limits (<= 30 KM default).
 * Accepts 5, 12, 20, 29, 30.0; rejects 30.1, 35, 50.
 */
export function evaluateDistanceLimit(
  distanceKm: number,
  role: "provider" | "passenger" = "passenger",
  maxAllowedKm: number = DEFAULT_MAX_RIDE_DISTANCE_KM,
): DistanceValidationOutcome {
  const rounded = Math.round(distanceKm * 100) / 100;
  const maxKm = Math.round(maxAllowedKm * 100) / 100;
  if (!Number.isFinite(rounded) || rounded <= 0) {
    return { allowed: false, distanceKm: 0, maxAllowedKm: maxKm, message: "Route distance could not be determined." };
  }
  if (rounded > maxKm) {
    return {
      allowed: false,
      distanceKm: rounded,
      maxAllowedKm: maxKm,
      message: distanceLimitMessage(role, maxKm),
    };
  }
  return { allowed: true, distanceKm: rounded, maxAllowedKm: maxKm, message: null };
}

/**
 * Prevents client-manipulated distance deflation below straight-line haversine distance.
 */
export function enforceMinimumPhysicalDistance(points: LatLng[], reportedDistanceKm: number | null): number {
  let straightKm = 0;
  for (let i = 0; i < points.length - 1; i++) {
    straightKm += haversineKm(points[i], points[i + 1]);
  }
  const roadEstimate = Math.round(straightKm * 1.3 * 100) / 100;
  if (reportedDistanceKm == null || !Number.isFinite(reportedDistanceKm) || reportedDistanceKm <= 0) {
    return roadEstimate;
  }
  // Driving distance on a road network cannot be shorter than straight-line distance
  return Math.round(Math.max(straightKm, reportedDistanceKm) * 100) / 100;
}

/**
 * Compute remaining distance & live ETA (minutes) for an in-progress ride.
 */
export function estimateLiveArrival(current: LatLng, target: LatLng, speedMps?: number | null): { remainingKm: number; etaMinutes: number } {
  const straightKm = haversineKm(current, target);
  const roadKm = Math.round(straightKm * 1.25 * 100) / 100;
  const effectiveSpeedKmh = speedMps && speedMps > 2 ? Math.min(70, Math.max(12, speedMps * 3.6)) : 28;
  const etaMinutes = roadKm < 0.15 ? 1 : Math.max(1, Math.round((roadKm / effectiveSpeedKmh) * 60));
  return { remainingKm: roadKm, etaMinutes };
}

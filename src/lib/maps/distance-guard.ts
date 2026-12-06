import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getRoute, type RouteResult } from "@/lib/maps/route";
import {
  DEFAULT_MAX_RIDE_DISTANCE_KM,
  QUETTA_CENTER,
  distanceLimitMessage,
  enforceMinimumPhysicalDistance,
  evaluateDistanceLimit,
  isWithinQuettaArea,
} from "@/lib/maps/quetta";
import type { LatLng, ServiceArea } from "@/lib/types";

export interface ServerRouteValidation extends RouteResult {
  maxDistanceKm: number;
  withinLimit: boolean;
  withinServiceArea: boolean;
  limitMessage: string | null;
  serviceAreaId: string | null;
  cityName: string;
  verificationToken: string;
}

function hmacSecret(): string {
  return process.env.IDENTITY_HMAC_KEY || process.env.PAYMENT_SANDBOX_SECRET || "urs-quetta-route-guard-dev-secret";
}

export function signRouteVerification(payload: {
  distanceKm: number;
  maxDistanceKm: number;
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  issuedAt: number;
}): string {
  const canonical = `${payload.distanceKm.toFixed(2)}:${payload.maxDistanceKm.toFixed(2)}:${payload.originLat.toFixed(4)},${payload.originLng.toFixed(4)}->${payload.destLat.toFixed(4)},${payload.destLng.toFixed(4)}@${payload.issuedAt}`;
  return createHmac("sha256", hmacSecret()).update(canonical).digest("hex");
}

export function verifyRouteSignature(
  payload: {
    distanceKm: number;
    maxDistanceKm: number;
    originLat: number;
    originLng: number;
    destLat: number;
    destLng: number;
    issuedAt: number;
  },
  signature: string,
  maxAgeMs = 15 * 60_000,
): boolean {
  if (!signature || Date.now() - payload.issuedAt > maxAgeMs) return false;
  const expected = signRouteVerification(payload);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(signature, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function getActiveServiceArea(): Promise<Pick<ServiceArea, "id" | "city_name" | "province" | "center_latitude" | "center_longitude" | "radius_km" | "maximum_ride_distance_km" | "allowed_vehicle_categories" | "is_active">> {
  try {
    const supabase = await supabaseServer();
    const { data } = await supabase
      .from("service_areas")
      .select("id, city_name, province, center_latitude, center_longitude, radius_km, maximum_ride_distance_km, allowed_vehicle_categories, is_active")
      .eq("is_active", true)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (data) {
      return {
        ...data,
        radius_km: Number(data.radius_km),
        maximum_ride_distance_km: Number(data.maximum_ride_distance_km),
      };
    }
  } catch {
    // Fall back gracefully when called without active Supabase connection (unit tests / local preview)
  }

  return {
    id: "00000000-0000-0000-0000-000000000001",
    city_name: "Quetta",
    province: "Balochistan",
    center_latitude: QUETTA_CENTER.lat,
    center_longitude: QUETTA_CENTER.lng,
    radius_km: DEFAULT_MAX_RIDE_DISTANCE_KM,
    maximum_ride_distance_km: DEFAULT_MAX_RIDE_DISTANCE_KM,
    allowed_vehicle_categories: ["bike", "car"],
    is_active: true,
  };
}

export async function validateRouteServerSide(opts: {
  points: LatLng[];
  role?: "provider" | "passenger";
  actionType?: "publish" | "search" | "booking" | "instant_quote" | "instant_request" | "commute" | "route_check";
  userId?: string | null;
  claimedDistanceKm?: number | null;
  logAttempt?: boolean;
}): Promise<ServerRouteValidation> {
  const { points, role = "passenger", actionType = "route_check", userId = null, claimedDistanceKm = null, logAttempt = false } = opts;
  const area = await getActiveServiceArea();
  const route = await getRoute(points);

  // Server computes real driving route; never allow a manipulated lower claimedDistanceKm
  const physicalFloor = enforceMinimumPhysicalDistance(points, route.distanceKm ?? claimedDistanceKm ?? null);
  const effectiveDistanceKm = route.distanceKm != null ? Math.max(physicalFloor, route.distanceKm) : physicalFloor;
  const maxDistanceKm = Number(area.maximum_ride_distance_km || DEFAULT_MAX_RIDE_DISTANCE_KM);

  const origin = points[0];
  const dest = points[points.length - 1];
  const withinServiceArea = isWithinQuettaArea(origin, Number(area.radius_km) + 20) || isWithinQuettaArea(dest, Number(area.radius_km) + 20);
  const distCheck = evaluateDistanceLimit(effectiveDistanceKm, role, maxDistanceKm);

  const withinLimit = distCheck.allowed && withinServiceArea;
  const limitMessage = !withinServiceArea
    ? `Rides are currently only available within ${area.city_name}, ${area.province} (${maxDistanceKm} KM limit).`
    : distCheck.message ?? (distCheck.allowed ? null : distanceLimitMessage(role, maxDistanceKm));

  if (logAttempt && userId) {
    try {
      const admin = supabaseAdmin();
      await admin.from("distance_validation_logs").insert({
        user_id: userId,
        action_type: actionType,
        distance_km: effectiveDistanceKm,
        max_allowed_km: maxDistanceKm,
        allowed: withinLimit,
        reason: limitMessage,
        origin_lat: origin.lat,
        origin_lng: origin.lng,
        dest_lat: dest.lat,
        dest_lng: dest.lng,
        service_area_id: area.id !== "00000000-0000-0000-0000-000000000001" ? area.id : null,
      });
    } catch {
      // Logging must never block route responses when service role is absent in dev
    }
  }

  const verificationToken = signRouteVerification({
    distanceKm: effectiveDistanceKm,
    maxDistanceKm,
    originLat: origin.lat,
    originLng: origin.lng,
    destLat: dest.lat,
    destLng: dest.lng,
    issuedAt: Date.now(),
  });

  return {
    ...route,
    distanceKm: effectiveDistanceKm,
    durationMin: route.durationMin ?? Math.max(3, Math.round((effectiveDistanceKm / 28) * 60)),
    maxDistanceKm,
    withinLimit,
    withinServiceArea,
    limitMessage,
    serviceAreaId: area.id,
    cityName: area.city_name,
    verificationToken,
  };
}

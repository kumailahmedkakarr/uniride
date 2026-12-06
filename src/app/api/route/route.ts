import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { geocode } from "@/lib/maps/route";
import { getActiveServiceArea, validateRouteServerSide } from "@/lib/maps/distance-guard";
import { QUETTA_CENTER } from "@/lib/maps/quetta";

const routeBody = z.object({
  points: z.array(z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })).min(2).max(7),
  role: z.enum(["provider", "passenger"]).optional(),
  context: z.enum(["publish", "search", "booking", "instant_quote", "instant_request", "commute", "route_check"]).optional(),
  logAttempt: z.boolean().optional(),
});

/** Authenticated proxy: server-side route computation, Quetta bounds, and 30 KM enforcement. */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const parsed = routeBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid points" }, { status: 400 });

  const validation = await validateRouteServerSide({
    points: parsed.data.points,
    role: parsed.data.role ?? "passenger",
    actionType: parsed.data.context ?? "route_check",
    userId: session.userId,
    logAttempt: parsed.data.logAttempt ?? false,
  });

  return NextResponse.json(validation);
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 80);
  const [results, area] = await Promise.all([geocode(q, QUETTA_CENTER), getActiveServiceArea()]);
  return NextResponse.json({
    results,
    geocoder: true,
    provider: process.env.MAPBOX_ACCESS_TOKEN ? "mapbox" : "nominatim",
    serviceArea: {
      city: area.city_name,
      province: area.province,
      maxDistanceKm: area.maximum_ride_distance_km,
      center: { lat: area.center_latitude, lng: area.center_longitude },
    },
  });
}

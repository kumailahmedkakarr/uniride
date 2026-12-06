import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { geocode, reverseGeocode } from "@/lib/maps/route";
import { validateRouteServerSide } from "@/lib/maps/distance-guard";
import { QUETTA_CENTER } from "@/lib/maps/quetta";

const routeBody = z.object({
  points: z.array(z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })).min(2).max(5),
  role: z.enum(["provider", "passenger"]).optional(),
});

/** Public route distance, geocoding, and reverse-geocoding helper for the landing Ride planner. */
export async function GET(req: NextRequest) {
  const latStr = req.nextUrl.searchParams.get("lat");
  const lngStr = req.nextUrl.searchParams.get("lng");
  if (latStr && lngStr) {
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return NextResponse.json({ error: "Invalid coordinates" }, { status: 400 });
    }
    const name = await reverseGeocode(lat, lng);
    return NextResponse.json({ name, lat, lng });
  }

  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 80);
  const results = await geocode(q, QUETTA_CENTER);
  return NextResponse.json({ results });
}

export async function POST(req: NextRequest) {
  const parsed = routeBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid points" }, { status: 400 });

  const validation = await validateRouteServerSide({
    points: parsed.data.points,
    role: parsed.data.role ?? "passenger",
    actionType: "route_check",
    logAttempt: false,
  });

  return NextResponse.json(validation);
}

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { validateRouteServerSide } from "@/lib/maps/distance-guard";

const validateSchema = z.object({
  points: z.array(z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })).min(2).max(7),
  role: z.enum(["provider", "passenger"]).default("passenger"),
  actionType: z.enum(["publish", "search", "booking", "instant_quote", "instant_request", "commute", "route_check"]).default("route_check"),
  claimedDistanceKm: z.number().positive().max(1000).optional().nullable(),
});

/**
 * Authoritative server-side route & 30 KM limit verification endpoint.
 * Rejects attempts exceeding the configured max ride distance (30 KM) with HTTP 422
 * and logs rejections for admin monitoring. Frontend distance overrides cannot bypass this check.
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const parsed = validateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid coordinates" }, { status: 400 });
  }

  const result = await validateRouteServerSide({
    points: parsed.data.points,
    role: parsed.data.role,
    actionType: parsed.data.actionType,
    userId: session.userId,
    claimedDistanceKm: parsed.data.claimedDistanceKm ?? null,
    logAttempt: true,
  });

  if (!result.withinLimit) {
    return NextResponse.json(
      {
        error: result.limitMessage,
        allowed: false,
        distanceKm: result.distanceKm,
        maxDistanceKm: result.maxDistanceKm,
        withinServiceArea: result.withinServiceArea,
        durationMin: result.durationMin,
        geometry: result.geometry,
        source: result.source,
      },
      { status: 422 },
    );
  }

  return NextResponse.json({
    allowed: true,
    ...result,
  });
}

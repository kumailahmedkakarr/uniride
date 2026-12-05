import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { geocode, getRoute } from "@/lib/maps/route";

const routeBody = z.object({ points: z.array(z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })).min(2).max(7) });

/** Authenticated proxy so the Mapbox secret token never reaches the browser. */
export async function POST(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const parsed = routeBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid points" }, { status: 400 });
  return NextResponse.json(await getRoute(parsed.data.points));
}

export async function GET(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 80);
  return NextResponse.json({ results: await geocode(q, { lat: 30.18, lng: 66.99 }), geocoder: Boolean(process.env.MAPBOX_ACCESS_TOKEN) });
}

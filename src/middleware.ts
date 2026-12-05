import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|offline|icons/|api/payments/webhook|api/cron|.*\\.(?:svg|png|jpg|jpeg|webp)$).*)"],
};

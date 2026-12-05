import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { resolveCampus } from "@/lib/auth/admin-scope";
import { supabaseServer } from "@/lib/supabase/server";

export async function GET(req: NextRequest) {
  const s = await getSession();
  if (!s?.isAdmin) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const campus = resolveCampus(s, req.nextUrl.searchParams.get("campus"));
  const period = req.nextUrl.searchParams.get("period");
  const days = period === "monthly" ? 365 : period === "weekly" ? 84 : 30;
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("admin_timeseries", { p_days: days, p_campus_id: campus });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const rows = (data ?? []) as Record<string, string | number>[];
  const cols = ["day", "rides_created", "rides_completed", "rides_cancelled", "bookings", "contributions", "commission", "new_users"];
  const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => String(r[c] ?? "")).join(","))].join("\n");
  return new NextResponse(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="urs-report-${days}d.csv"` },
  });
}

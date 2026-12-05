import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, pkr } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { FilterBar } from "@/components/admin/filter-bar";
import { StatusBadge } from "@/components/ui/badge";
import { RpcButton } from "@/components/ui/rpc-button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import Link from "next/link";

export const metadata = { title: "Rides" };

export default async function RidesAdmin({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const supabase = await supabaseServer();
  const { data: campuses } = await supabase.from("campuses").select("id, name");
  let q = supabase.from("rides").select("*, profiles(id, full_name), vehicles(plate_number, category_code)").order("departure_at", { ascending: false }).limit(200);
  if (sp.status) q = q.eq("status", sp.status);
  if (sp.campus) q = q.eq("campus_id", sp.campus);
  if (sp.date) q = q.gte("departure_at", `${sp.date}T00:00:00+05:00`).lt("departure_at", `${sp.date}T23:59:59+05:00`);
  const { data } = await q;
  const rows = (data ?? []) as unknown as { id: string; origin_name: string; destination_name: string; departure_at: string; status: string; seats_total: number; seats_available: number; per_seat_contribution: number; distance_km: number; distance_source: string; profiles: { id: string; full_name: string }; vehicles: { plate_number: string; category_code: string } }[];
  return (
    <>
      <PageHeader title="Ride Management" />
      <FilterBar values={sp} filters={[
        { name: "status", label: "Status", type: "select", options: [["scheduled", "Scheduled"], ["in_progress", "In progress"], ["completed", "Completed"], ["cancelled", "Cancelled"]] },
        { name: "campus", label: "Campus", type: "select", options: (campuses ?? []).map((c) => [c.id, c.name]) },
        { name: "date", label: "Departure date", type: "date" },
      ]} />
      {rows.length === 0 ? <EmptyState title="No rides found" /> : (
        <div className="rounded-2xl border border-slate-200 bg-white">
          <Table>
            <THead><tr><TH>Departure</TH><TH>Route</TH><TH>Provider</TH><TH>Seats</TH><TH>Per seat</TH><TH>Status</TH><TH /></tr></THead>
            <TBody>{rows.map((r) => (
              <TR key={r.id}>
                <TD className="whitespace-nowrap">{dateTime(r.departure_at)}</TD>
                <TD>{r.origin_name} → {r.destination_name}<div className="text-xs text-slate-500">{r.distance_km} km ({r.distance_source})</div></TD>
                <TD><Link className="hover:underline" href={`/admin/users/${r.profiles.id}`}>{r.profiles.full_name}</Link><div className="font-mono text-xs text-slate-500">{r.vehicles.plate_number}</div></TD>
                <TD>{r.seats_total - r.seats_available}/{r.seats_total}</TD>
                <TD>{pkr(r.per_seat_contribution)}</TD>
                <TD><StatusBadge status={r.status} /></TD>
                <TD>{r.status === "scheduled" && <RpcButton size="sm" variant="outline" fn="admin_cancel_ride" args={{ p_ride_id: r.id }} reasonArg="p_reason" label="Cancel" confirm="Passengers will be notified." />}</TD>
              </TR>
            ))}</TBody>
          </Table>
        </div>
      )}
    </>
  );
}

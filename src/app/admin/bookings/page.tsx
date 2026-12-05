import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, humanize, pkr } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { FilterBar } from "@/components/admin/filter-bar";
import { StatusBadge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

export const metadata = { title: "Bookings" };

export default async function BookingsAdmin({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const supabase = await supabaseServer();
  let q = supabase.from("ride_requests").select("*, profiles(full_name), rides(destination_name, departure_at, status), ride_passengers(status)").order("created_at", { ascending: false }).limit(200);
  if (sp.status) q = q.eq("status", sp.status);
  if (sp.method) q = q.eq("payment_method", sp.method);
  const { data } = await q;
  const rows = (data ?? []) as unknown as { id: string; seats: number; status: string; payment_method: string; quoted_contribution: number; pickup_name: string; dropoff_name: string; created_at: string; profiles: { full_name: string }; rides: { destination_name: string; departure_at: string; status: string }; ride_passengers: { status: string }[] }[];
  return (
    <>
      <PageHeader title="Booking Management" />
      <FilterBar values={sp} filters={[
        { name: "status", label: "Request status", type: "select", options: ["pending", "accepted", "rejected", "cancelled_by_passenger", "cancelled_by_provider", "expired"].map((v) => [v, humanize(v)]) },
        { name: "method", label: "Payment", type: "select", options: [["cash", "Cash"], ["digital", "Digital"]] },
      ]} />
      {rows.length === 0 ? <EmptyState title="No bookings found" /> : (
        <div className="rounded-2xl border border-slate-200 bg-white">
          <Table>
            <THead><tr><TH>Requested</TH><TH>Passenger</TH><TH>Ride</TH><TH>Segment</TH><TH>Seats</TH><TH>Contribution</TH><TH>Request</TH><TH>Trip</TH></tr></THead>
            <TBody>{rows.map((b) => (
              <TR key={b.id}>
                <TD className="whitespace-nowrap">{dateTime(b.created_at)}</TD>
                <TD>{b.profiles.full_name}</TD>
                <TD>→ {b.rides.destination_name}<div className="text-xs text-slate-500">{dateTime(b.rides.departure_at)}</div></TD>
                <TD className="text-xs">{b.pickup_name} → {b.dropoff_name}</TD>
                <TD>{b.seats}</TD>
                <TD>{pkr(b.quoted_contribution, { decimals: true })}<div className="text-xs text-slate-500">{humanize(b.payment_method)}</div></TD>
                <TD><StatusBadge status={b.status} /></TD>
                <TD><StatusBadge status={b.ride_passengers?.[0]?.status} /></TD>
              </TR>
            ))}</TBody>
          </Table>
        </div>
      )}
    </>
  );
}

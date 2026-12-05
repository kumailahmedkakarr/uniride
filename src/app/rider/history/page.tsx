import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, pkr } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Card } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { StatusBadge } from "@/components/ui/badge";

export const metadata = { title: "Ride history" };

export default async function History() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const { data } = await supabase.from("rides").select("id, origin_name, destination_name, departure_at, completed_at, distance_km, seats_total, per_seat_contribution, status, ride_passengers(status)")
    .eq("provider_id", s.userId).in("status", ["completed", "cancelled"]).order("departure_at", { ascending: false }).limit(200);
  type R = { id: string; origin_name: string; destination_name: string; departure_at: string; distance_km: number; per_seat_contribution: number; status: string; ride_passengers: { status: string }[] };
  return (
    <>
      <PageHeader title="Ride History" />
      {(data ?? []).length === 0 ? <EmptyState title="No past rides" /> : (
        <Card className="overflow-hidden"><Table>
          <THead><TR><TH>Date</TH><TH>Route</TH><TH>Distance</TH><TH>Passengers carried</TH><TH>Per seat</TH><TH>Status</TH></TR></THead>
          <TBody>{((data ?? []) as unknown as R[]).map((r) => (
            <TR key={r.id}><TD>{dateTime(r.departure_at)}</TD><TD><Link className="hover:underline" href={`/rider/rides/${r.id}`}>{r.origin_name} → {r.destination_name}</Link></TD>
              <TD>{r.distance_km} km</TD><TD>{r.ride_passengers.filter((p) => p.status === "completed").length}</TD>
              <TD>{pkr(r.per_seat_contribution, { decimals: true })}</TD><TD><StatusBadge status={r.status} /></TD></TR>))}
          </TBody>
        </Table></Card>
      )}
    </>
  );
}

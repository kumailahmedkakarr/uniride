import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, pkr } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export const metadata = { title: "My rides" };

export default async function MyRides({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const s = await requireSession();
  const { status = "upcoming" } = await searchParams;
  const supabase = await supabaseServer();
  let q = supabase.from("rides").select("id, origin_name, destination_name, departure_at, seats_total, seats_available, per_seat_contribution, status").eq("provider_id", s.userId);
  q = status === "upcoming" ? q.in("status", ["scheduled", "in_progress"]).order("departure_at") : q.in("status", ["completed", "cancelled"]).order("departure_at", { ascending: false }).limit(100);
  const { data } = await q;
  return (
    <>
      <PageHeader title="My Offered Rides" actions={<Button asChild><Link href="/rider/offer">Offer a ride</Link></Button>} />
      <div className="mb-4 flex gap-2">
        {["upcoming", "past"].map((t) => <Button key={t} asChild size="sm" variant={status === t ? "dark" : "outline"}><Link href={`?status=${t}`}>{t === "upcoming" ? "Upcoming & active" : "Past"}</Link></Button>)}
      </div>
      {(data ?? []).length === 0 ? <EmptyState title="No rides" /> : (
        <Card className="overflow-hidden">
          <Table>
            <THead><TR><TH>Route</TH><TH>Departure</TH><TH>Seats booked</TH><TH>Per seat</TH><TH>Status</TH></TR></THead>
            <TBody>
              {(data ?? []).map((r) => (
                <TR key={r.id}>
                  <TD><Link className="font-medium hover:underline" href={`/rider/rides/${r.id}`}>{r.origin_name} → {r.destination_name}</Link></TD>
                  <TD>{dateTime(r.departure_at)}</TD>
                  <TD>{r.seats_total - r.seats_available}/{r.seats_total}</TD>
                  <TD>{pkr(r.per_seat_contribution, { decimals: true })}</TD>
                  <TD><StatusBadge status={r.status} /></TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      )}
    </>
  );
}

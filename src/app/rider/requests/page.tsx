import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, humanize, pkr } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RpcButton } from "@/components/ui/rpc-button";
import { LiveRefresh } from "@/components/shell/live-refresh";
import type { ProviderRequest } from "../rides/[id]/page";

export const metadata = { title: "Booking requests" };

export default async function Requests() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const { data: rides } = await supabase.from("rides").select("id, origin_name, destination_name, departure_at, seats_available").eq("provider_id", s.userId).eq("status", "scheduled").order("departure_at");
  const groups = await Promise.all((rides ?? []).map(async (r) => {
    const { data } = await supabase.rpc("get_ride_requests_for_provider", { p_ride_id: r.id });
    return { ride: r, requests: ((data ?? []) as ProviderRequest[]).filter((x) => x.status === "pending") };
  }));
  const withPending = groups.filter((g) => g.requests.length > 0);
  return (
    <>
      <LiveRefresh table="ride_requests" />
      <PageHeader title="Booking Requests" description="Accept passengers you are comfortable travelling with. Requests expire automatically if not answered." />
      {withPending.length === 0 ? <EmptyState title="No pending requests" description="New requests for your scheduled rides will appear here instantly." /> : (
        <div className="space-y-4">
          {withPending.map(({ ride, requests }) => (
            <Card key={ride.id}>
              <CardHeader><CardTitle><Link className="hover:underline" href={`/rider/rides/${ride.id}`}>{ride.origin_name} → {ride.destination_name}</Link></CardTitle>
                <p className="text-sm text-slate-500">{dateTime(ride.departure_at)} · {ride.seats_available} seat(s) left</p></CardHeader>
              <CardContent>
                <ul className="divide-y">{requests.map((r) => (
                  <li key={r.request_id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-semibold">{r.passenger_name} {r.passenger_verified && <span className="text-xs text-emerald-700">✓ Verified {humanize(r.passenger_category)}</span>}</p>
                      <p className="text-slate-500">★ {Number(r.passenger_rating).toFixed(1)} · {r.seats} seat(s) · {r.pickup_name} → {r.dropoff_name} · {pkr(r.quoted_contribution, { decimals: true })} ({humanize(r.payment_method)})</p>
                      {r.message && <p className="italic">“{r.message}”</p>}
                    </div>
                    <div className="flex gap-2">
                      <RpcButton fn="respond_booking" args={{ p_request_id: r.request_id, p_accept: true }} label="Accept" size="sm" />
                      <RpcButton fn="respond_booking" args={{ p_request_id: r.request_id, p_accept: false }} reasonArg="p_note" reasonRequired={false} reasonLabel="Reason (optional)" label="Reject" size="sm" variant="outline" />
                    </div>
                  </li>))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, humanize } from "@/lib/format";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { ComplaintForm } from "./complaint-form";

export async function SupportPage() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [{ data: complaints }, { data: bookings }, { data: myRides }] = await Promise.all([
    supabase.from("complaints").select("*").eq("reporter_id", s.userId).order("created_at", { ascending: false }),
    supabase.rpc("get_my_bookings"),
    supabase.from("rides").select("id, destination_name, departure_at").eq("provider_id", s.userId).order("departure_at", { ascending: false }).limit(20),
  ]);
  const rides = [
    ...((bookings ?? []) as { ride_id: string; destination_name: string; departure_at: string }[]).map((b) => ({ id: b.ride_id, label: `Booked: → ${b.destination_name} (${dateTime(b.departure_at)})` })),
    ...(myRides ?? []).map((r) => ({ id: r.id, label: `Offered: → ${r.destination_name} (${dateTime(r.departure_at)})` })),
  ];
  return (
    <>
      <PageHeader title="Support" description="Report a safety issue, payment problem or anything else. Safety reports are prioritised." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>New complaint</CardTitle><CardDescription>For emergencies use the SOS button or call 15 / 1122.</CardDescription></CardHeader>
          <CardContent><ComplaintForm userId={s.userId} rides={rides} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>My complaints</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {(complaints ?? []).length === 0 ? <p className="text-sm text-slate-500">You have not filed any complaints.</p> : (complaints ?? []).map((c) => (
              <div key={c.id} className="rounded-xl bg-slate-50 p-3 text-sm">
                <div className="flex justify-between"><span className="font-medium">{humanize(c.category)}</span><StatusBadge status={c.status} /></div>
                <p className="mt-1 text-slate-700">{c.description}</p>
                {c.resolution && <p className="mt-1 text-xs text-emerald-800">Resolution: {c.resolution}</p>}
                <p className="mt-1 text-xs text-slate-400">{dateTime(c.created_at)}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

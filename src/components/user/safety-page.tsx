import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime } from "@/lib/format";
import { PageHeader } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { SosButton } from "@/components/safety/sos-button";

export async function SafetyPage({ contactsHref }: { contactsHref: string }) {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [{ count }, { data: settings }, { data: alerts }] = await Promise.all([
    supabase.from("emergency_contacts").select("id", { count: "exact", head: true }).eq("profile_id", s.userId),
    supabase.from("admin_settings").select("key, value").in("key", ["location.retention_days", "safety.helmet_required", "safety.seatbelt_required"]),
    supabase.from("sos_alerts").select("id, status, created_at").eq("raised_by", s.userId).order("created_at", { ascending: false }).limit(5),
  ]);
  const set = Object.fromEntries((settings ?? []).map((x) => [x.key, x.value]));
  return (
    <>
      <PageHeader title="Safety Center" actions={<SosButton size="lg" />} />
      <div className="grid gap-4 md:grid-cols-2">
        <Card><CardHeader><CardTitle>Before every ride</CardTitle></CardHeader><CardContent className="space-y-2 text-sm text-slate-700">
          <p>✔ Match the rider&apos;s name, photo and number plate with the app before getting in.</p>
          <p>✔ Share your <b>start OTP</b> only when you are with the rider at pickup. The trip cannot start without it.</p>
          <p>✔ Share your <b>finish OTP</b> only when you reach your drop-off.</p>
          {set["safety.helmet_required"] && <p>✔ Motorcycles: driver and passenger must wear helmets.</p>}
          {set["safety.seatbelt_required"] && <p>✔ Cars: everyone wears a seat belt.</p>}
          <p>✔ Turn on live location sharing for the whole journey.</p>
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Emergency contacts</CardTitle></CardHeader><CardContent className="space-y-3 text-sm">
          <p>You have <b>{count ?? 0}</b> emergency contact(s). They are notified when you press SOS (when SMS is configured).</p>
          <Link className="font-semibold text-emerald-700 underline" href={contactsHref}>Manage emergency contacts</Link>
          <p className="pt-2">Pakistan emergency numbers: <a className="font-semibold underline" href="tel:15">Police 15</a> · <a className="font-semibold underline" href="tel:1122">Rescue 1122</a> · <a className="font-semibold underline" href="tel:115">Edhi 115</a></p>
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Your privacy</CardTitle></CardHeader><CardContent className="space-y-2 text-sm text-slate-700">
          <p>Your CNIC is encrypted and shown only masked. Other users never see it.</p>
          <p>Number plates are masked until a booking is confirmed; phone numbers are shared only between confirmed riders and passengers.</p>
          <p>Live GPS is recorded only while a ride is in progress, visible only to people on that ride and the safety team, and deleted after {String(set["location.retention_days"] ?? 30)} days.</p>
          <p>You can block any user from your ride or profile pages.</p>
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Your recent SOS alerts</CardTitle></CardHeader><CardContent className="space-y-1 text-sm">
          {(alerts ?? []).length === 0 ? <p className="text-slate-500">None.</p> : (alerts ?? []).map((a) => <div key={a.id} className="flex justify-between"><span>{dateTime(a.created_at)}</span><StatusBadge status={a.status} /></div>)}
        </CardContent></Card>
      </div>
    </>
  );
}

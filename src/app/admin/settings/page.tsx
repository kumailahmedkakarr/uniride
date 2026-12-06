import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, pkr } from "@/lib/format";
import { PageHeader, Alert } from "@/components/ui/misc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SettingEditor } from "@/components/admin/setting-editor";
import { CategoryEditor, FeeEditor } from "./editors";

export const metadata = { title: "System settings" };

const GROUPS: [string, string, string][] = [
  ["fuel.", "Petrol contribution engine", "Reference petrol price and distance assumptions used to compute every contribution."],
  ["commission.", "Commission & dues", "Rate, due dates, grace period, reminders and automatic suspension."],
  ["booking.", "Booking limits", "Seat limits, how far ahead rides can be published and request expiry."],
  ["cancellation.", "Cancellation rules", "Late-cancellation thresholds (late cancellations are recorded in the audit log)."],
  ["ride.", "Ride operation", "Ride start window."],
  ["instant.", "Ride now (on-demand)", "Turn on-demand requests on or off, the matching radius, how long a request searches, and when idle riders are taken offline."],
  ["payments.", "Payments", "Sandbox keeps all digital payments in clearly-labelled test mode. Switch to live only after gateway credentials are configured and tested."],
  ["safety.", "Safety", "Emergency contacts and helmet / seat-belt policy."],
  ["location.", "Location privacy & distance limits", "GPS retention period and maximum allowed ride distance (30 KM default; synced with Service Areas)."],
  ["service_area.", "Service area", "Default city configuration. Manage cities, radiuses, and active areas in Live Location & Service Area."],
  ["notifications.", "Notifications", "Push and email channels."],
  ["app.", "Languages", "Enabled interface languages (ISO codes)."],
];

export default async function Settings() {
  const s = await requireAdmin();
  const supabase = await supabaseServer();
  const [{ data: settings }, { data: cats }, { data: fees }] = await Promise.all([
    supabase.from("admin_settings").select("*").order("key"),
    supabase.from("vehicle_categories").select("*").order("code"),
    supabase.from("vehicle_fee_settings").select("*").order("effective_from", { ascending: false }),
  ]);
  const all = settings ?? [];
  return (
    <>
      <PageHeader title="System Settings" description="All operational values live in the database — no code changes needed. Every change is validated server-side and audit-logged." />
      {!s.isSuperAdmin && <Alert tone="info" className="mb-4">Read-only: only super admins can change system settings.</Alert>}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Vehicle registration fees</CardTitle><CardDescription>New fees apply to future payments only. Paid registrations keep the fee they paid.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            {(cats ?? []).map((c) => {
              const history = (fees ?? []).filter((f) => f.category_code === c.code);
              return (
                <div key={c.code} className="rounded-xl bg-slate-50 p-3">
                  <FeeEditor category={c.code} name={c.name} current={Number(history[0]?.fee_amount ?? 0)} disabled={!s.isSuperAdmin} />
                  <p className="mt-2 text-xs text-slate-500">History: {history.slice(0, 5).map((h) => `${pkr(h.fee_amount)} from ${dateTime(h.effective_from)}`).join(" · ")}</p>
                </div>
              );
            })}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Vehicle categories & fuel efficiency</CardTitle><CardDescription>Default mileage is used when a provider does not declare one.</CardDescription></CardHeader>
          <CardContent className="space-y-3">{(cats ?? []).map((c) => <CategoryEditor key={c.code} category={c} disabled={!s.isSuperAdmin} />)}</CardContent>
        </Card>
        {GROUPS.map(([prefix, title, desc]) => {
          const items = all.filter((x) => x.key.startsWith(prefix));
          if (!items.length) return null;
          return (
            <Card key={prefix}>
              <CardHeader><CardTitle>{title}</CardTitle><CardDescription>{desc}</CardDescription></CardHeader>
              <CardContent>{items.map((x) => <SettingEditor key={x.key} settingKey={x.key} value={x.value} description={x.description} disabled={!s.isSuperAdmin} />)}</CardContent>
            </Card>
          );
        })}
      </div>
    </>
  );
}

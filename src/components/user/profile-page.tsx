import Link from "next/link";
import { ArrowLeftRight, ArrowRight, Bike, Info, PlusCircle, UserRound } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { signAsUser } from "@/lib/storage-user";
import { humanize } from "@/lib/format";
import { PageHeader, KeyValue, Alert } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { ProfileForms, LicenceUpload, BlockedUsers } from "./profile-forms";
import { NotificationSettingsPanel } from "@/components/shell/notification-settings";

export async function ProfilePage({ showLicence }: { showLicence?: boolean }) {
  const s = await requireSession();
  const p = s.profile;
  const supabase = await supabaseServer();
  const [{ data: campus }, { data: blocks }, { data: settings }, { data: vehicles }] = await Promise.all([
    supabase.from("campuses").select("university_name, name").eq("id", p.campus_id).maybeSingle(),
    supabase.from("user_blocks").select("blocked_id, created_at"),
    supabase.from("admin_settings").select("value").eq("key", "app.languages").maybeSingle(),
    supabase.from("vehicles").select("id, category_code, make, model, plate_number, status").eq("owner_id", s.userId),
  ]);
  const avatar = await signAsUser(supabase, "profile-photos", [p.avatar_path]);
  const myVehicles = vehicles ?? [];
  const isProvider = s.roles.some((r) => r.role === "provider") || myVehicles.length > 0;

  return (
    <>
      <PageHeader title="Profile" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center gap-4">
            {p.avatar_path && avatar[p.avatar_path] ? <img src={avatar[p.avatar_path]} alt="" className="size-16 rounded-2xl object-cover" /> : <div className="size-16 rounded-2xl bg-slate-200" />}
            <div><CardTitle>{p.full_name}</CardTitle><CardDescription>{humanize(p.user_category)} · {campus?.university_name} {campus?.name}</CardDescription></div>
          </CardHeader>
          <CardContent>
            <KeyValue items={[
              ["University ID", p.university_id_number], ["CNIC", <span key="c" className="font-mono">{p.cnic_masked}</span>],
              ["Email", p.email], ["Identity", <StatusBadge key="v" status={p.verification_status} />],
              ["Driving licence", <StatusBadge key="l" status={p.licence_status} />], ["Rating", `${Number(p.rating_avg).toFixed(2)} ★ (${p.rating_count})`],
            ]} />
            {p.verification_status !== "verified" && (
              <Alert tone={p.verification_status === "rejected" ? "error" : "info"} className="mt-4">
                {p.verification_status === "pending" ? "Your identity is under review." : <>Verify your identity to book and offer rides. <Link className="font-semibold underline" href="/onboarding/verify">Start verification</Link></>}
              </Alert>
            )}
            <p className="mt-4 text-xs text-slate-500">Name, university ID, category and campus are locked after verification. Contact the URS office to request re-verification.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Passenger &amp; Rider Accounts</CardTitle>
            <CardDescription>Use one account to book rides and offer seats on your bike or car. Switch modes anytime.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white text-slate-800 shadow-xs">
                  <UserRound className="size-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-slate-900">Passenger (Booking)</p>
                  <p className="text-xs text-slate-500">Active · Request bikes &amp; cars</p>
                </div>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href="/passenger">Open</Link>
              </Button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-emerald-600 text-white">
                    <Bike className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Rider (Bike / Car Owner)</p>
                    <p className="text-xs text-slate-500">
                      {myVehicles.length > 0
                        ? `${myVehicles.length} vehicle(s) registered under this account`
                        : "Have a bike or car? Register it under this account"}
                    </p>
                  </div>
                </div>
                {isProvider ? (
                  <Button asChild size="sm" variant="brand">
                    <Link href="/rider">
                      <ArrowLeftRight className="size-3.5" />
                      Switch to Rider
                    </Link>
                  </Button>
                ) : (
                  <Button asChild size="sm" variant="brand">
                    <Link href="/rider/vehicles/new">
                      <PlusCircle className="size-3.5" />
                      Register bike
                    </Link>
                  </Button>
                )}
              </div>

              {myVehicles.length > 0 && (
                <ul className="mt-3 space-y-1.5 border-t border-slate-200 pt-2.5 text-xs">
                  {myVehicles.map((v) => (
                    <li key={v.id} className="flex items-center justify-between gap-2">
                      <Link href={`/rider/vehicles/${v.id}`} className="truncate font-medium text-slate-800 hover:underline">
                        {v.make} {v.model} · <span className="font-mono">{v.plate_number}</span>
                      </Link>
                      <StatusBadge status={v.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline">
                <Link href="/rider/vehicles/new">
                  <PlusCircle className="size-3.5" />
                  {myVehicles.length > 0 ? "Add another vehicle" : "Register as a Rider"}
                </Link>
              </Button>
              {!showLicence && p.licence_status !== "verified" && (
                <Button asChild size="sm" variant="outline">
                  <Link href="/rider/profile">Upload driving licence</Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <ProfileForms userId={s.userId} phone={p.phone} language={p.preferred_language} languages={(settings?.value as string[]) ?? ["en"]} />
        <NotificationSettingsPanel compact />
        {showLicence && (
          <Card>
            <CardHeader><CardTitle>Driving licence</CardTitle><CardDescription>Required before your vehicle can be approved.</CardDescription></CardHeader>
            <CardContent>
              {p.licence_status === "verified" ? <Alert tone="success">Your driving licence is verified.</Alert>
                : p.licence_status === "pending" ? <Alert tone="info">Your licence is under review.</Alert>
                : <LicenceUpload userId={s.userId} rejected={p.licence_status === "rejected"} />}
            </CardContent>
          </Card>
        )}
        <BlockedUsers ids={(blocks ?? []).map((b) => b.blocked_id)} />
        <Card className="border-[#0B1F46]/15 bg-[#0B1F46] text-white lg:col-span-2">
          <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/10 text-[#E5AA24]">
                <Info className="size-5" />
              </span>
              <div>
                <p className="font-display text-base font-bold">About University Ride Sharing</p>
                <p className="text-xs text-white/80">
                  Official BUITEMS campus carpooling &amp; petrol cost-sharing pilot, Quetta 30 KM standards, and safety policies.
                </p>
              </div>
            </div>
            <Button asChild size="sm" variant="warning">
              <Link href="/about">
                Read more
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

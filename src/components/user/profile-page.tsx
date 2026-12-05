import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { signAsUser } from "@/lib/storage-user";
import { humanize } from "@/lib/format";
import { PageHeader, KeyValue, Alert } from "@/components/ui/misc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { ProfileForms, LicenceUpload, BlockedUsers } from "./profile-forms";

export async function ProfilePage({ showLicence }: { showLicence?: boolean }) {
  const s = await requireSession();
  const p = s.profile;
  const supabase = await supabaseServer();
  const [{ data: campus }, { data: blocks }, { data: settings }] = await Promise.all([
    supabase.from("campuses").select("university_name, name").eq("id", p.campus_id).maybeSingle(),
    supabase.from("user_blocks").select("blocked_id, created_at"),
    supabase.from("admin_settings").select("value").eq("key", "app.languages").maybeSingle(),
  ]);
  const avatar = await signAsUser(supabase, "profile-photos", [p.avatar_path]);
  return (
    <>
      <PageHeader title="Profile" />
      <div className="grid gap-4 lg:grid-cols-2">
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
        <ProfileForms userId={s.userId} phone={p.phone} language={p.preferred_language} languages={(settings?.value as string[]) ?? ["en"]} />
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
      </div>
    </>
  );
}

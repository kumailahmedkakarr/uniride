"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { registerLicence } from "@/lib/actions/identity";
import { passwordSchema } from "@/lib/validation/schemas";
import { errorMessage } from "@/lib/format";
import { normalizePhone } from "@/lib/security/mask";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FileUpload } from "@/components/forms/file-upload";

export function ProfileForms({ userId, phone, language, languages }: { userId: string; phone: string; language: string; languages: string[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader><CardTitle>Contact & security</CardTitle></CardHeader>
      <CardContent className="space-y-5">
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const ph = String(fd.get("phone"));
          if (!/^(\+92|0)?3\d{9}$/.test(ph.replace(/[\s-]/g, ""))) return setMsg("Enter a valid Pakistani mobile number");
          start(async () => {
            const { error } = await supabaseBrowser().from("profiles").update({ phone: normalizePhone(ph), preferred_language: fd.get("lang") }).eq("id", userId);
            setMsg(error ? errorMessage(error) : "Saved");
            router.refresh();
          });
        }}>
          <Field label="Mobile number" htmlFor="phone"><Input id="phone" name="phone" defaultValue={phone} /></Field>
          <Field label="Language" htmlFor="lang"><Select id="lang" name="lang" defaultValue={language}>{languages.map((l) => <option key={l} value={l}>{l === "ur" ? "اردو (Urdu)" : l === "en" ? "English" : l}</option>)}</Select></Field>
          <div className="flex items-center gap-2 sm:col-span-2"><Button size="sm" disabled={pending}>Save</Button>{msg && <span className="text-sm text-slate-600">{msg}</span>}</div>
        </form>
        <FileUpload bucket="profile-photos" userId={userId} prefix="avatar" label="Profile photo" hint="JPG/PNG/WebP · max 2 MB" accept="image/jpeg,image/png,image/webp"
          onUploaded={async (path) => {
            const { error } = await supabaseBrowser().from("profiles").update({ avatar_path: path }).eq("id", userId);
            if (error) return errorMessage(error);
            router.refresh();
          }} />
        <form className="grid gap-3 border-t pt-4 sm:grid-cols-3 sm:items-end" onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const fd = new FormData(form);
          const current = String(fd.get("currentPw") ?? "");
          const parsed = passwordSchema.safeParse(fd.get("pw"));
          if (!current) return setPwMsg("Enter your current password");
          if (!parsed.success) return setPwMsg(parsed.error.issues[0].message);
          if (fd.get("pw") !== fd.get("pw2")) return setPwMsg("New passwords do not match");
          const sb = supabaseBrowser();
          const { data: { user } } = await sb.auth.getUser();
          if (!user?.email) return setPwMsg("Please sign in again");
          // Re-check the current password so an unattended, signed-in device cannot change it.
          const { error: authError } = await sb.auth.signInWithPassword({ email: user.email, password: current });
          if (authError) return setPwMsg("Current password is incorrect");
          const { error } = await sb.auth.updateUser({ password: parsed.data });
          setPwMsg(error ? (/different from the old/i.test(error.message) ? "Choose a password you have not used before" : error.message) : "Password updated");
          if (!error) form.reset();
        }}>
          <Field label="Current password" htmlFor="currentPw"><Input id="currentPw" name="currentPw" type="password" autoComplete="current-password" /></Field>
          <Field label="New password" htmlFor="pw"><Input id="pw" name="pw" type="password" autoComplete="new-password" /></Field>
          <Field label="Confirm new password" htmlFor="pw2"><Input id="pw2" name="pw2" type="password" autoComplete="new-password" /></Field>
          <div className="flex items-center gap-3 sm:col-span-3"><Button size="sm" variant="outline">Change password</Button>{pwMsg && <span className="text-sm text-slate-600" role="status">{pwMsg}</span>}</div>
        </form>
      </CardContent>
    </Card>
  );
}

export function LicenceUpload({ userId, rejected }: { userId: string; rejected: boolean }) {
  const router = useRouter();
  const [path, setPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      {rejected && <p className="text-sm text-red-600">Your previous licence was rejected. Upload a clear, valid licence.</p>}
      <FileUpload bucket="driving-licenses" userId={userId} prefix="licence" label="Driving licence (front)" done={Boolean(path)} onUploaded={(p) => { setPath(p); }} />
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => {
        e.preventDefault();
        if (!path) return setError("Upload the licence image first");
        const fd = new FormData(e.currentTarget);
        start(async () => {
          const err = await registerLicence({ path, licenceNumber: String(fd.get("num")), expiresOn: String(fd.get("exp")) });
          if (err) return setError(err);
          router.refresh();
        });
      }}>
        <Field label="Licence number" htmlFor="num" hint="Encrypted; shown masked"><Input id="num" name="num" required /></Field>
        <Field label="Expiry date" htmlFor="exp"><Input id="exp" name="exp" type="date" required /></Field>
        {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}
        <Button className="sm:col-span-2" disabled={pending || !path}>Submit licence for review</Button>
      </form>
    </div>
  );
}

export function BlockedUsers({ ids }: { ids: string[] }) {
  const router = useRouter();
  if (!ids.length) return null;
  return (
    <Card>
      <CardHeader><CardTitle>Blocked users ({ids.length})</CardTitle></CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p className="text-slate-500">Blocked users cannot book your rides and you will not see theirs.</p>
        {ids.map((id) => (
          <div key={id} className="flex items-center justify-between"><span className="font-mono text-xs">{id.slice(0, 8)}…</span>
            <Button size="sm" variant="ghost" onClick={async () => { await supabaseBrowser().from("user_blocks").delete().eq("blocked_id", id); router.refresh(); }}>Unblock</Button></div>
        ))}
      </CardContent>
    </Card>
  );
}

/** Used on ride pages to block the other party. */
export function BlockUserButton({ userId, targetId, name }: { userId: string; targetId: string; name: string }) {
  const router = useRouter();
  const [done, setDone] = useState(false);
  return (
    <Button size="sm" variant="ghost" disabled={done} onClick={async () => {
      if (!confirm(`Block ${name}? You will not be matched with them again.`)) return;
      const { error } = await supabaseBrowser().from("user_blocks").insert({ blocker_id: userId, blocked_id: targetId });
      if (!error) { setDone(true); router.refresh(); }
    }}>{done ? "Blocked" : "Block user"}</Button>
  );
}

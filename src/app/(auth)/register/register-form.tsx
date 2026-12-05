"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";
import { registerSchema } from "@/lib/validation/schemas";
import { validateUpload } from "@/lib/security/files";
import { registerAction, type RegisterState } from "./actions";

export function RegisterForm({ campuses }: { campuses: { id: string; university_name: string; name: string }[] }) {
  const [state, action, pending] = useActionState<RegisterState, FormData>(registerAction, { ok: false });
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const errors = { ...state.fieldErrors, ...clientErrors };

  if (state.ok) {
    return (
      <div className="mt-6 space-y-4">
        <Alert tone="success" title="Almost there">{state.message}</Alert>
        <Button asChild className="w-full"><Link href="/login">Go to sign in</Link></Button>
      </div>
    );
  }

  return (
    <form
      action={action}
      className="mt-6 grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        const fd = new FormData(e.currentTarget);
        const parsed = registerSchema.safeParse(Object.fromEntries(fd));
        const errs: Record<string, string> = {};
        if (!parsed.success) parsed.error.issues.forEach((i) => (errs[String(i.path[0])] ??= i.message));
        const photo = fd.get("photo") as File | null;
        const pe = photo && photo.size ? validateUpload("profile-photos", photo) : "A profile photo is required";
        if (pe) errs.photo = pe;
        if (fd.get("password") !== fd.get("confirmPassword")) errs.confirmPassword = "Passwords do not match";
        setClientErrors(errs);
        if (Object.keys(errs).length) e.preventDefault();
      }}
    >
      <Field label="Full legal name (as on CNIC)" htmlFor="fullName" error={errors.fullName} className="sm:col-span-2">
        <Input id="fullName" name="fullName" autoComplete="name" required />
      </Field>
      <Field label="I am a" htmlFor="category" error={errors.category}>
        <Select id="category" name="category" defaultValue="student"><option value="student">Student</option><option value="staff">University staff</option></Select>
      </Field>
      <Field label="Campus" htmlFor="campusId" error={errors.campusId}>
        <Select id="campusId" name="campusId" required defaultValue="">
          <option value="" disabled>Select campus</option>
          {campuses.map((c) => <option key={c.id} value={c.id}>{c.university_name} — {c.name}</option>)}
        </Select>
      </Field>
      <Field label="CMS ID / Employee ID" htmlFor="universityId" error={errors.universityId}>
        <Input id="universityId" name="universityId" required />
      </Field>
      <Field label="CNIC" htmlFor="cnic" error={errors.cnic} hint="Encrypted and never shown to other users">
        <Input id="cnic" name="cnic" inputMode="numeric" placeholder="54400-1234567-1" required />
      </Field>
      <Field label="Email" htmlFor="email" error={errors.email}><Input id="email" name="email" type="email" autoComplete="email" required /></Field>
      <Field label="Mobile number" htmlFor="phone" error={errors.phone}><Input id="phone" name="phone" type="tel" placeholder="03001234567" autoComplete="tel" required /></Field>
      <Field label="Password" htmlFor="password" error={errors.password} hint="At least 10 characters with a letter and a number">
        <Input id="password" name="password" type="password" autoComplete="new-password" required />
      </Field>
      <Field label="Confirm password" htmlFor="confirmPassword" error={errors.confirmPassword}>
        <Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required />
      </Field>
      <Field label="Profile photo" htmlFor="photo" error={errors.photo} hint="Clear face photo · JPG/PNG/WebP · max 2 MB" className="sm:col-span-2">
        <Input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" className="py-2" required />
      </Field>
      <label className="flex items-start gap-2 text-sm text-slate-600 sm:col-span-2">
        <input type="checkbox" name="acceptTerms" className="mt-1" required />
        <span>I confirm these details are mine and accept the URS cost-sharing terms, safety rules (helmets / seat belts) and privacy policy.</span>
      </label>
      {errors.acceptTerms && <p className="text-xs text-red-600 sm:col-span-2">{errors.acceptTerms}</p>}
      {state.message && !state.ok && <Alert tone="error" className="sm:col-span-2">{state.message}</Alert>}
      <Button size="lg" className="sm:col-span-2" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <Lock />}Create account</Button>
    </form>
  );
}

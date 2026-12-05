import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { ResetForm } from "./reset-form";

export const metadata = { title: "Set a new password" };

/** Reached from the reset email via /auth/callback, which signs the user in for this step. */
export default async function ResetPasswordPage() {
  const { data: { user } } = await (await supabaseServer()).auth.getUser();
  if (!user) {
    return (
      <>
        <h1 className="text-2xl font-bold">Link expired</h1>
        <p className="mt-2 text-sm text-slate-600">This password reset link is invalid or has already been used.</p>
        <Link className="mt-4 inline-block font-semibold text-emerald-700" href="/forgot-password">Request a new link</Link>
      </>
    );
  }
  return (
    <>
      <h1 className="text-2xl font-bold">Set a new password</h1>
      <p className="mt-1 text-sm text-slate-500">For {user.email}. You will stay signed in on this device.</p>
      <ResetForm />
    </>
  );
}

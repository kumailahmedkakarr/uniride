"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { loginSchema } from "@/lib/validation/schemas";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  return (
    <form
      className="mt-6 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = loginSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
        if (!parsed.success) return setError(parsed.error.issues[0].message);
        start(async () => {
          setError(null);
          const { error } = await supabaseBrowser().auth.signInWithPassword(parsed.data);
          if (error) return setError(error.message === "Email not confirmed" ? "Please confirm your email first — check your inbox." : "Incorrect email or password");
          router.replace(next);
          router.refresh();
        });
      }}
    >
      <Field label="Email" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required /></Field>
      <Field label="Password" htmlFor="password"><Input id="password" name="password" type="password" autoComplete="current-password" required /></Field>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      <Button className="w-full" size="lg" disabled={pending}>{pending && <Loader2 className="animate-spin" />}Sign in</Button>
      <button
        type="button"
        className="w-full text-center text-sm text-slate-500 hover:text-slate-800"
        onClick={async (e) => {
          const email = (e.currentTarget.form?.elements.namedItem("email") as HTMLInputElement)?.value;
          if (!email) return setError("Enter your email first");
          await supabaseBrowser().auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth/callback?next=/passenger/profile` });
          setResetSent(true);
        }}
      >
        {resetSent ? "If that email exists, a reset link is on its way." : "Forgot password?"}
      </button>
    </form>
  );
}

"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2, LogIn, Mail } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { loginSchema } from "@/lib/validation/schemas";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null);
  const [resent, setResent] = useState<string | null>(null);

  const resend = () => start(async () => {
    if (!unconfirmed) return;
    const { error } = await supabaseBrowser().auth.resend({
      type: "signup",
      email: unconfirmed,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding/verify` },
    });
    setResent(error ? (/rate|seconds/i.test(error.message) ? "Please wait a minute before asking again." : error.message) : `A new confirmation link was sent to ${unconfirmed}.`);
  });

  return (
    <form
      className="mt-6 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = loginSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
        if (!parsed.success) return setError(parsed.error.issues[0].message);
        start(async () => {
          setError(null); setUnconfirmed(null); setResent(null);
          const { error } = await supabaseBrowser().auth.signInWithPassword(parsed.data);
          if (error) {
            if (error.code === "email_not_confirmed" || /not confirmed/i.test(error.message)) {
              setUnconfirmed(parsed.data.email);
              return setError("Please confirm your email first — open the link we sent you.");
            }
            if (/rate|too many/i.test(error.message)) return setError("Too many attempts. Please wait a few minutes and try again.");
            return setError("Incorrect email or password");
          }
          router.replace(next);
          router.refresh();
        });
      }}
    >
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@university.edu.pk" required />
      </Field>
      <Field label="Password" htmlFor="password">
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            className="pr-11"
            required
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            className="absolute right-2.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </Field>
      <div className="flex justify-end">
        <Link className="text-xs font-semibold text-emerald-700 hover:underline underline-offset-4" href="/forgot-password">
          Forgot password?
        </Link>
      </div>
      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700" role="alert">{error}</p>}
      {unconfirmed && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
          {resent ?? "Didn't get the email?"}{" "}
          {!resent && (
            <button type="button" onClick={resend} disabled={pending} className="inline-flex items-center gap-1 font-semibold underline">
              <Mail className="size-4" />Resend confirmation email
            </button>
          )}
        </div>
      )}
      <Button className="w-full" size="lg" variant="brand" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <LogIn />}Sign in
      </Button>
    </form>
  );
}

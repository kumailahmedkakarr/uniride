"use client";
import { useState, useTransition } from "react";
import { Loader2, Mail } from "lucide-react";
import { z } from "zod";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/misc";

const email = z.string().trim().toLowerCase().email("Enter a valid email");

export function ForgotForm() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (sentTo) {
    return (
      <Alert tone="success" title="Check your email" className="mt-6">
        If an account exists for {sentTo}, a password reset link is on its way. It works once and expires after an hour. Check spam if you
        don&apos;t see it within a few minutes.
      </Alert>
    );
  }
  return (
    <form
      className="mt-6 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = email.safeParse(new FormData(e.currentTarget).get("email"));
        if (!parsed.success) return setError(parsed.error.issues[0].message);
        start(async () => {
          setError(null);
          const { error } = await supabaseBrowser().auth.resetPasswordForEmail(parsed.data, {
            redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
          });
          // Rate limits are the only error worth showing; never reveal whether the email exists.
          if (error && /rate|seconds/i.test(error.message)) return setError("Too many requests. Please wait a minute and try again.");
          setSentTo(parsed.data);
        });
      }}
    >
      <Field label="Email" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required /></Field>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      <Button className="w-full" size="lg" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <Mail />}Send reset link</Button>
    </form>
  );
}

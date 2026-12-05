"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { passwordSchema } from "@/lib/validation/schemas";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

export function ResetForm() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="mt-6 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const parsed = passwordSchema.safeParse(fd.get("password"));
        if (!parsed.success) return setError(parsed.error.issues[0].message);
        if (fd.get("password") !== fd.get("confirm")) return setError("Passwords do not match");
        start(async () => {
          const { error } = await supabaseBrowser().auth.updateUser({ password: parsed.data });
          if (error) return setError(/different from the old/i.test(error.message) ? "Choose a password you have not used before." : error.message);
          router.replace("/dashboard?password=updated");
          router.refresh();
        });
      }}
    >
      <Field label="New password" htmlFor="password" hint="At least 10 characters with a letter and a number">
        <Input id="password" name="password" type="password" autoComplete="new-password" required />
      </Field>
      <Field label="Confirm new password" htmlFor="confirm"><Input id="confirm" name="confirm" type="password" autoComplete="new-password" required /></Field>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      <Button className="w-full" size="lg" disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <KeyRound />}Save new password</Button>
    </form>
  );
}

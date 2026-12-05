"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/format";
import { Button, type ButtonProps } from "./button";
import { Dialog, DialogContent, DialogTrigger } from "./dialog";
import { Textarea } from "./input";

/**
 * Calls a Postgres function as the signed-in user. Authorisation and
 * validation happen inside the function (security definer + checks), so
 * this button carries no authority of its own.
 */
export function RpcButton({
  fn, args, label, confirm, reasonLabel, reasonArg, reasonRequired = true, onDone, successMessage, ...button
}: {
  fn: string;
  args: Record<string, unknown>;
  label: React.ReactNode;
  confirm?: string;
  reasonLabel?: string;
  reasonArg?: string;
  reasonRequired?: boolean;
  onDone?: (data: unknown) => void;
  successMessage?: string;
} & Omit<ButtonProps, "onClick">) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");

  const run = (extra: Record<string, unknown> = {}) =>
    start(async () => {
      setError(null);
      const { data, error } = await supabaseBrowser().rpc(fn, { ...args, ...extra });
      if (error) return setError(errorMessage(error));
      setOpen(false);
      setReason("");
      if (successMessage) setDone(successMessage);
      onDone?.(data);
      router.refresh();
    });

  if (reasonArg) {
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button {...button}>{label}</Button>
        </DialogTrigger>
        <DialogContent title={typeof label === "string" ? label : "Confirm"} description={confirm}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (reasonRequired && reason.trim().length < 3) return setError("Please enter a reason");
              run({ [reasonArg]: reason.trim() || null });
            }}
          >
            <label className="text-sm font-medium text-slate-700" htmlFor={`r-${fn}`}>{reasonLabel ?? "Reason"}</label>
            <Textarea id={`r-${fn}`} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} autoFocus />
            {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" variant={button.variant} disabled={pending}>{pending && <Loader2 className="animate-spin" />}Confirm</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button {...button} disabled={pending || button.disabled} onClick={() => (!confirm || window.confirm(confirm)) && run()}>
        {pending && <Loader2 className="animate-spin" />}
        {label}
      </Button>
      {error && <span className="max-w-xs text-xs text-red-600" role="alert">{error}</span>}
      {done && !error && <span className="text-xs text-emerald-700">{done}</span>}
    </span>
  );
}

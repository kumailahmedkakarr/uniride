"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/format";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

/** Edits one admin_settings key through admin_update_setting (validated server-side). */
export function SettingEditor({ settingKey, value, description, disabled }: { settingKey: string; value: unknown; description?: string | null; disabled?: boolean }) {
  const router = useRouter();
  const kind = Array.isArray(value) ? "array" : typeof value;
  const [draft, setDraft] = useState(kind === "array" ? (value as string[]).join(", ") : String(value));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  function parse(): unknown {
    if (kind === "number") return Number(draft);
    if (kind === "boolean") return draft === "true";
    if (kind === "array") return draft.split(",").map((s) => s.trim()).filter(Boolean);
    return draft;
  }

  return (
    <form className="grid gap-2 border-b border-slate-100 py-3 last:border-0 sm:grid-cols-[1fr_220px_auto] sm:items-center"
      onSubmit={(e) => {
        e.preventDefault();
        const v = parse();
        if (kind === "number" && !Number.isFinite(v as number)) return setError("Enter a number");
        start(async () => {
          setError(null);
          const { error } = await supabaseBrowser().rpc("admin_update_setting", { p_key: settingKey, p_value: v });
          if (error) return setError(errorMessage(error));
          setSaved(true);
          router.refresh();
          setTimeout(() => setSaved(false), 2000);
        });
      }}>
      <div>
        <p className="font-mono text-xs text-slate-500">{settingKey}</p>
        <p className="text-sm text-slate-800">{description}</p>
        {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
      </div>
      {kind === "boolean" ? (
        <Select value={draft} onChange={(e) => setDraft(e.target.value)} disabled={disabled} aria-label={settingKey}><option value="true">Enabled</option><option value="false">Disabled</option></Select>
      ) : settingKey === "payments.mode" ? (
        <Select value={draft} onChange={(e) => setDraft(e.target.value)} disabled={disabled} aria-label={settingKey}><option value="sandbox">Sandbox (test)</option><option value="live">Live gateways</option></Select>
      ) : (
        <Input value={draft} onChange={(e) => setDraft(e.target.value)} inputMode={kind === "number" ? "decimal" : undefined} disabled={disabled} aria-label={settingKey} />
      )}
      <Button size="sm" variant="outline" disabled={pending || disabled}>{pending ? <Loader2 className="animate-spin" /> : saved ? <Check /> : null}Save</Button>
    </form>
  );
}

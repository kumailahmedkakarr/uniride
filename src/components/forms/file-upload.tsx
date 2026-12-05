"use client";
import { useRef, useState } from "react";
import { CheckCircle2, Loader2, Upload } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { safeObjectPath, validateUpload, type BucketName } from "@/lib/security/files";
import { cn } from "@/lib/utils";

/** Uploads straight to the user's own folder in a private bucket (storage RLS enforces ownership). */
export function FileUpload({ bucket, userId, prefix, label, hint, onUploaded, done, accept }: {
  bucket: BucketName; userId: string; prefix: string; label: string; hint?: string;
  onUploaded: (path: string, file: File) => Promise<string | null | void> | void; done?: boolean; accept?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);

  async function handle(file: File) {
    const invalid = validateUpload(bucket, file);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    const path = safeObjectPath(userId, prefix, file.type);
    const { error } = await supabaseBrowser().storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false });
    if (error) {
      setBusy(false);
      return setError(error.message);
    }
    const err = await onUploaded(path, file);
    setBusy(false);
    if (err) return setError(err);
    setName(file.name);
  }

  return (
    <div className={cn("rounded-xl border border-dashed p-4", done ? "border-emerald-300 bg-emerald-50/50" : "border-slate-300")}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-800">{label}</p>
          <p className="text-xs text-slate-500">{name ?? hint ?? "JPG, PNG, WebP or PDF · max 5 MB"}</p>
        </div>
        <button type="button" onClick={() => ref.current?.click()} disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-50">
          {busy ? <Loader2 className="size-4 animate-spin" /> : done ? <CheckCircle2 className="size-4 text-emerald-600" /> : <Upload className="size-4" />}
          {done ? "Replace" : "Upload"}
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-red-600" role="alert">{error}</p>}
      <input ref={ref} type="file" hidden accept={accept ?? "image/jpeg,image/png,image/webp,application/pdf"}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handle(f); e.target.value = ""; }} />
    </div>
  );
}

import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { BucketName } from "@/lib/security/files";

/**
 * Short-lived signed URLs. Callers must only pass paths that the current
 * user is already authorised to see (e.g. returned by an RLS-protected query
 * or a security-definer read model).
 */
export async function signedUrls(bucket: BucketName, paths: (string | null | undefined)[], expiresIn = 300): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  if (unique.length === 0) return {};
  const { data } = await supabaseAdmin().storage.from(bucket).createSignedUrls(unique, expiresIn);
  const out: Record<string, string> = {};
  data?.forEach((d) => {
    if (d.signedUrl && d.path) out[d.path] = d.signedUrl;
  });
  return out;
}

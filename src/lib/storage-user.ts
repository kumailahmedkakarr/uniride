import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Signs URLs with the *user's* client, so storage RLS (owner / scoped admin) decides access. */
export async function signAsUser(supabase: SupabaseClient, bucket: string, paths: (string | null | undefined)[], expiresIn = 300) {
  const list = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  if (!list.length) return {} as Record<string, string>;
  const { data } = await supabase.storage.from(bucket).createSignedUrls(list, expiresIn);
  return Object.fromEntries((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path!, d.signedUrl])) as Record<string, string>;
}

/** Strips characters that would break a PostgREST `or=` filter. */
export function searchTerm(q: string | undefined): string | null {
  const t = (q ?? "").replace(/[,()*%\\]/g, " ").trim().slice(0, 60);
  return t.length >= 2 ? t : null;
}

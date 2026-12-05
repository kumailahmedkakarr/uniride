"use server";
import { supabaseServer } from "@/lib/supabase/server";
import { getSession } from "@/lib/auth/session";
import { decryptSensitive } from "@/lib/security/identity";

/** Super-admin only, reason required, audited in the database before decryption happens. */
export async function revealCnic(profileId: string, reason: string): Promise<{ cnic?: string; error?: string }> {
  const s = await getSession();
  if (!s?.isSuperAdmin) return { error: "Super admin permission required" };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("admin_get_cnic_ciphertext", { p_profile_id: profileId, p_reason: reason });
  if (error) return { error: error.message };
  const d = decryptSensitive(String(data));
  return { cnic: `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}` };
}

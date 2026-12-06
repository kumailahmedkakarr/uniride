"use server";
import { headers } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/env";
import { registerSchema } from "@/lib/validation/schemas";
import { cnicHmac, encryptSensitive, universityIdHmac } from "@/lib/security/identity";
import { maskCnic, normalizeCnic, normalizePhone } from "@/lib/security/mask";
import { safeObjectPath, validateUpload } from "@/lib/security/files";

export type RegisterState = { ok: boolean; message?: string; fieldErrors?: Record<string, string> };

const IDENTITY_BLOCKED =
  "An account with these identity details already exists or is under review. If this is you, sign in; otherwise contact the URS office.";

export async function registerAction(_: RegisterState, form: FormData): Promise<RegisterState> {
  const parsed = registerSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    parsed.error.issues.forEach((i) => (fieldErrors[String(i.path[0])] ??= i.message));
    return { ok: false, fieldErrors, message: "Please fix the highlighted fields" };
  }
  const v = parsed.data;
  const photo = form.get("photo");
  if (!(photo instanceof File) || photo.size === 0) return { ok: false, fieldErrors: { photo: "A profile photo is required" } };
  const photoError = validateUpload("profile-photos", photo);
  if (photoError) return { ok: false, fieldErrors: { photo: photoError } };

  const admin = supabaseAdmin();
  const { data: campus } = await admin.from("campuses").select("id, university_name, is_active").eq("id", v.campusId).maybeSingle();
  if (!campus?.is_active) return { ok: false, fieldErrors: { campusId: "Choose an active campus" } };

  const cnicHash = cnicHmac(v.cnic);
  const cmsHash = universityIdHmac(campus.university_name, v.universityId);
  const { data: precheck, error: preErr } = await admin.rpc("identity_precheck", { p_cnic_hmac: cnicHash, p_cms_hmac: cmsHash });
  if (preErr) return { ok: false, message: "Registration is temporarily unavailable. Please try again." };
  if (precheck === "blocked_suspended" || precheck === "blocked_verified") {
    await admin.from("audit_logs").insert({ action: "registration_blocked", entity_type: "identity", entity_id: null, details: { reason: precheck } });
    return { ok: false, message: IDENTITY_BLOCKED };
  }

  // Create the auth user (sends the confirmation email).
  const origin = (await headers()).get("origin") ?? serverEnv().NEXT_PUBLIC_APP_URL;
  const supabase = await supabaseServer();
  const nextPath = v.accountIntent === "passenger" ? "/onboarding/verify" : "/onboarding/verify?intent=rider";
  const { data: signUp, error: signUpError } = await supabase.auth.signUp({
    email: v.email,
    password: v.password,
    options: {
      emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
      data: { account_intent: v.accountIntent },
    },
  });
  if (signUpError) return { ok: false, message: signUpError.message };
  const user = signUp.user;
  if (!user || (user.identities && user.identities.length === 0)) {
    return { ok: false, fieldErrors: { email: "This email is already registered. Sign in instead." } };
  }

  const rollback = async (message: string): Promise<RegisterState> => {
    await admin.auth.admin.deleteUser(user.id);
    return { ok: false, message };
  };

  // Profile + encrypted identity, written with the service role (users cannot insert profiles).
  const path = safeObjectPath(user.id, "avatar", photo.type);
  const upload = await admin.storage.from("profile-photos").upload(path, photo, { contentType: photo.type, upsert: false });
  if (upload.error) return rollback("Could not upload your photo. Please try again.");

  const { error: profileError } = await admin.from("profiles").insert({
    id: user.id,
    full_name: v.fullName,
    email: v.email,
    phone: normalizePhone(v.phone),
    user_category: v.category,
    campus_id: v.campusId,
    university_id_number: v.universityId.toUpperCase(),
    cms_hmac: cmsHash,
    cnic_masked: maskCnic(v.cnic),
    avatar_path: path,
  });
  if (profileError) return rollback(profileError.code === "23505" ? "This email is already registered." : "Could not create your profile.");

  const { error: secretError } = await admin.from("identity_secrets").insert({
    profile_id: user.id,
    cnic_hmac: cnicHash,
    cnic_ciphertext: encryptSensitive(normalizeCnic(v.cnic)),
  });
  if (secretError) return rollback("Could not store identity details securely.");

  if (precheck === "duplicate_pending") await admin.rpc("_flag_duplicates", { p_profile: user.id });
  await admin.from("audit_logs").insert({
    actor_id: user.id,
    action: "registered",
    entity_type: "profile",
    entity_id: user.id,
    details: { duplicate: precheck === "duplicate_pending", account_intent: v.accountIntent },
  });

  const riderNote =
    v.accountIntent === "passenger"
      ? ""
      : " Once verified, register your bike or car under the same account to switch between booking and offering rides.";

  return {
    ok: true,
    message: signUp.session
      ? `Account created. Continue to identity verification.${riderNote}`
      : `We sent a confirmation link to ${v.email}. Confirm your email, then upload your identity documents to get verified.${riderNote}`,
  };
}

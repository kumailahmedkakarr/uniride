"use server";
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getSession } from "@/lib/auth/session";
import { pathBelongsTo } from "@/lib/security/files";
import { encryptSensitive, identityHmac } from "@/lib/security/identity";
import { maskLicence } from "@/lib/security/mask";
import { licenceSchema } from "@/lib/validation/schemas";

const ID_DOCS = ["cnic_front", "cnic_back", "student_card", "staff_card", "selfie"] as const;

async function objectExists(bucket: string, path: string) {
  const [folder, file] = path.split("/");
  const { data } = await supabaseAdmin().storage.from(bucket).list(folder, { search: file, limit: 1 });
  return Boolean(data?.some((o) => o.name === file));
}

/** Records an uploaded identity document after verifying ownership and existence server-side. */
export async function registerIdentityDocument(docType: (typeof ID_DOCS)[number], path: string): Promise<string | null> {
  const s = await getSession();
  if (!s?.profile) return "Please sign in again";
  if (!ID_DOCS.includes(docType)) return "Unknown document type";
  if (docType === "student_card" && s.profile.user_category !== "student") return "Upload a staff card";
  if (docType === "staff_card" && s.profile.user_category !== "staff") return "Upload a student card";
  if (s.profile.verification_status === "verified" || s.profile.verification_status === "pending") return "Your verification is already " + s.profile.verification_status;
  if (!pathBelongsTo(s.userId, path) || !(await objectExists("identity-documents", path))) return "Upload not found";
  const { error } = await supabaseAdmin().from("identity_documents").insert({
    profile_id: s.userId, doc_type: docType, bucket: "identity-documents", storage_path: path,
  });
  if (error) return "Could not save the document";
  revalidatePath("/onboarding/verify");
  return null;
}

export async function registerLicence(input: { path: string; licenceNumber: string; expiresOn: string }): Promise<string | null> {
  const s = await getSession();
  if (!s?.profile) return "Please sign in again";
  const parsed = licenceSchema.safeParse(input);
  if (!parsed.success) return parsed.error.issues[0].message;
  if (new Date(parsed.data.expiresOn) <= new Date()) return "This licence has expired";
  if (s.profile.licence_status === "verified" || s.profile.licence_status === "pending") return "Your licence is already " + s.profile.licence_status;
  if (!pathBelongsTo(s.userId, input.path) || !(await objectExists("driving-licenses", input.path))) return "Upload not found";
  const normalized = parsed.data.licenceNumber.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const admin = supabaseAdmin();
  const { error } = await admin.from("identity_documents").insert({
    profile_id: s.userId, doc_type: "driving_licence", bucket: "driving-licenses", storage_path: input.path,
    doc_number_ciphertext: encryptSensitive(normalized), doc_number_hmac: identityHmac("licence", normalized),
    doc_number_masked: maskLicence(normalized), expires_on: parsed.data.expiresOn,
  });
  if (error) return "Could not save the licence";
  await admin.from("profiles").update({ licence_status: "pending" }).eq("id", s.userId);
  revalidatePath("/rider", "layout");
  return null;
}

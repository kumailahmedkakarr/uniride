import "server-only";
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { serverEnv } from "@/lib/env";
import { normalizeCnic, normalizeUniversityId } from "@/lib/security/mask";

/** Keyed HMAC for duplicate detection; the key never leaves the server. */
export function identityHmac(purpose: "cnic" | "cms" | "licence", value: string): string {
  return createHmac("sha256", serverEnv().IDENTITY_HMAC_KEY).update(`${purpose}:${value}`).digest("hex");
}

export function cnicHmac(cnic: string) {
  return identityHmac("cnic", normalizeCnic(cnic));
}

/** CMS / employee ids are unique per university, so the university is part of the hashed value. */
export function universityIdHmac(university: string, id: string) {
  return identityHmac("cms", `${university.trim().toUpperCase()}:${normalizeUniversityId(id)}`);
}

/** AES-256-GCM. Format: v1.<iv>.<tag>.<ciphertext> (base64url). */
export function encryptSensitive(plain: string): string {
  const key = Buffer.from(serverEnv().IDENTITY_ENCRYPTION_KEY, "base64");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

export function decryptSensitive(payload: string): string {
  const [v, iv, tag, ct] = payload.split(".");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("Unsupported ciphertext format");
  const key = Buffer.from(serverEnv().IDENTITY_ENCRYPTION_KEY, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
}

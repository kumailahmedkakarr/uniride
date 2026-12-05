/** Upload validation shared by client (UX) and server (enforcement). Buckets also enforce MIME/size. */
export const BUCKETS = {
  "profile-photos": { maxBytes: 2 * 1024 * 1024, mime: ["image/jpeg", "image/png", "image/webp"] },
  "vehicle-photos": { maxBytes: 5 * 1024 * 1024, mime: ["image/jpeg", "image/png", "image/webp"] },
  "vehicle-documents": { maxBytes: 5 * 1024 * 1024, mime: ["image/jpeg", "image/png", "image/webp", "application/pdf"] },
  "identity-documents": { maxBytes: 5 * 1024 * 1024, mime: ["image/jpeg", "image/png", "image/webp", "application/pdf"] },
  "driving-licenses": { maxBytes: 5 * 1024 * 1024, mime: ["image/jpeg", "image/png", "image/webp", "application/pdf"] },
  "payment-receipts": { maxBytes: 5 * 1024 * 1024, mime: ["image/jpeg", "image/png", "image/webp", "application/pdf"] },
} as const;
export type BucketName = keyof typeof BUCKETS;

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

export function validateUpload(bucket: BucketName, file: { type: string; size: number }): string | null {
  const rule = BUCKETS[bucket];
  if (!(rule.mime as readonly string[]).includes(file.type)) return `Unsupported file type. Allowed: ${rule.mime.map((m) => EXT[m]).join(", ")}`;
  if (file.size <= 0) return "File is empty";
  if (file.size > rule.maxBytes) return `File is larger than ${Math.round(rule.maxBytes / 1024 / 1024)} MB`;
  return null;
}

/** Safe, unguessable object path: <uid>/<prefix>-<uuid>.<ext> (matches storage_name_ok()). */
export function safeObjectPath(userId: string, prefix: string, mime: string): string {
  const cleanPrefix = prefix.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 30) || "file";
  return `${userId}/${cleanPrefix}-${crypto.randomUUID()}.${EXT[mime] ?? "bin"}`;
}

export function pathBelongsTo(userId: string, path: string): boolean {
  return /^[0-9a-f-]{36}\/[A-Za-z0-9_-]{1,80}\.(jpg|jpeg|png|webp|pdf)$/.test(path) && path.startsWith(`${userId}/`);
}

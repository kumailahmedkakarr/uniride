import { describe, expect, it } from "vitest";
import { pathBelongsTo, safeObjectPath, validateUpload } from "@/lib/security/files";

const uid = "3f2a8c4e-1b2d-4c5e-8f9a-0b1c2d3e4f5a";
// Mirrors public.storage_name_ok() in the storage migration.
const STORAGE_NAME_OK = /^[0-9a-f-]{36}\/[A-Za-z0-9_-]{1,80}\.(jpg|jpeg|png|webp|pdf)$/;

describe("upload validation", () => {
  it("enforces MIME types and size limits per bucket", () => {
    expect(validateUpload("identity-documents", { type: "application/pdf", size: 1000 })).toBeNull();
    expect(validateUpload("profile-photos", { type: "application/pdf", size: 1000 })).toMatch(/Unsupported/);
    expect(validateUpload("profile-photos", { type: "image/png", size: 3 * 1024 * 1024 })).toMatch(/larger/);
    expect(validateUpload("vehicle-photos", { type: "image/png", size: 0 })).toMatch(/empty/);
  });
  it("generates paths accepted by the storage policy and scoped to the owner", () => {
    const p = safeObjectPath(uid, "cnic_front", "image/jpeg");
    expect(p).toMatch(STORAGE_NAME_OK);
    expect(p.startsWith(`${uid}/`)).toBe(true);
    expect(safeObjectPath(uid, "../../etc", "application/pdf")).toMatch(STORAGE_NAME_OK);
  });
  it("detects paths that belong to another user or attempt traversal", () => {
    expect(pathBelongsTo(uid, `${uid}/x.pdf`)).toBe(true);
    expect(pathBelongsTo(uid, `00000000-0000-0000-0000-000000000000/x.pdf`)).toBe(false);
    expect(pathBelongsTo(uid, `${uid}/../other/x.pdf`)).toBe(false);
  });
});

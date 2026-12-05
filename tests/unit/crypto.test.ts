import { describe, expect, it } from "vitest";
import { cnicHmac, decryptSensitive, encryptSensitive, identityHmac, universityIdHmac } from "@/lib/security/identity";

describe("identity cryptography", () => {
  it("produces stable keyed hashes that ignore formatting", () => {
    expect(cnicHmac("54400-1234567-3")).toBe(cnicHmac("5440012345673"));
    expect(universityIdHmac("buitems", "12-345")).toBe(universityIdHmac("BUITEMS", "12345"));
    expect(cnicHmac("5440012345673")).toMatch(/^[0-9a-f]{64}$/);
  });
  it("separates hash domains so a CNIC can never collide with a CMS id", () => {
    expect(identityHmac("cnic", "123")).not.toBe(identityHmac("licence", "123"));
  });
  it("round-trips AES-256-GCM with a fresh IV each time", () => {
    const a = encryptSensitive("5440012345673");
    const b = encryptSensitive("5440012345673");
    expect(a).not.toBe(b);
    expect(a).not.toContain("5440012345673");
    expect(decryptSensitive(a)).toBe("5440012345673");
  });
  it("rejects tampered ciphertext", () => {
    const [v, iv, tag, ct] = encryptSensitive("secret").split(".");
    const flipped = Buffer.from(ct, "base64url");
    flipped[0] ^= 1;
    expect(() => decryptSensitive([v, iv, tag, flipped.toString("base64url")].join("."))).toThrow();
  });
});

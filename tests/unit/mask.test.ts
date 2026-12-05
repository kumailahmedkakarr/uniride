import { describe, expect, it } from "vitest";
import { isValidCnic, maskCnic, maskLicence, normalizeCnic, normalizePhone, normalizePlate, normalizeUniversityId } from "@/lib/security/mask";

describe("identity masking & normalisation", () => {
  it("normalises and validates CNIC", () => {
    expect(normalizeCnic("54400-1234567-3")).toBe("5440012345673");
    expect(isValidCnic("54400-1234567-3")).toBe(true);
    expect(isValidCnic("12345")).toBe(false);
  });
  it("never reveals the middle seven CNIC digits", () => {
    const m = maskCnic("5440012345673");
    expect(m).toBe("54400-*******-3");
    expect(m).not.toContain("1234567");
    expect(maskCnic("garbage")).toBe("*****-*******-*");
  });
  it("masks licences except the last four characters", () => {
    expect(maskLicence("QTA 123456")).toBe("*****3456");
    expect(maskLicence("123")).toBe("****");
  });
  it("normalises plates and university ids so formatting cannot create duplicates", () => {
    expect(normalizePlate("qa-1234")).toBe(normalizePlate("QA 1234"));
    expect(normalizeUniversityId(" 12-345 ")).toBe("12345");
  });
  it("normalises Pakistani mobile numbers", () => {
    expect(normalizePhone("0300-1234567")).toBe("+923001234567");
    expect(normalizePhone("923001234567")).toBe("+923001234567");
  });
});

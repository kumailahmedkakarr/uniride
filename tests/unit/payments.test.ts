import { describe, expect, it } from "vitest";
import { jazzcashSecureHash } from "@/lib/payments/jazzcash";
import { sandboxProvider, signSandbox } from "@/lib/payments/sandbox";
import { createHmac } from "node:crypto";

describe("JazzCash secure hash", () => {
  it("hashes salt + sorted non-empty pp_ values and ignores pp_SecureHash", () => {
    const salt = "s4lt";
    const fields = { pp_Amount: "7000", pp_BillReference: "ref", pp_Description: "", pp_SecureHash: "x", other: "ignored" };
    const expected = createHmac("sha256", salt).update("s4lt&7000&ref").digest("hex").toUpperCase();
    expect(jazzcashSecureHash(fields, salt)).toBe(expected);
  });
});

describe("sandbox webhook verification", () => {
  const body = (o: object) => JSON.stringify({ paymentId: "p1", providerRef: "r1", amount: 70, outcome: "succeeded", ts: Date.now(), ...o });
  it("accepts a correctly signed, fresh payload", async () => {
    const b = body({});
    const r = await sandboxProvider.verifyWebhook(b, new Headers({ "x-sandbox-signature": signSandbox(b) }));
    expect(r).toMatchObject({ paymentId: "p1", amount: 70, outcome: "succeeded" });
  });
  it("rejects a bad signature", async () => {
    await expect(sandboxProvider.verifyWebhook(body({}), new Headers({ "x-sandbox-signature": "0".repeat(64) }))).rejects.toThrow(/signature/);
  });
  it("rejects a payload whose amount was changed after signing", async () => {
    const b = body({});
    const sig = signSandbox(b);
    await expect(sandboxProvider.verifyWebhook(b.replace('"amount":70', '"amount":1'), new Headers({ "x-sandbox-signature": sig }))).rejects.toThrow();
  });
  it("rejects stale (replayed) payloads", async () => {
    const b = body({ ts: Date.now() - 10 * 60_000 });
    await expect(sandboxProvider.verifyWebhook(b, new Headers({ "x-sandbox-signature": signSandbox(b) }))).rejects.toThrow(/Stale/);
  });
});

import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { PaymentConfigError, WebhookSignatureError, type PaymentProvider } from "./types";

/**
 * JazzCash hosted-checkout adapter.
 * Required env: JAZZCASH_MERCHANT_ID, JAZZCASH_PASSWORD, JAZZCASH_INTEGRITY_SALT, JAZZCASH_CHECKOUT_URL.
 * The secure hash follows JazzCash's documented scheme (HMAC-SHA256 over the
 * integrity salt + '&'-joined values of non-empty pp_* fields sorted by name).
 * Verify field names and the endpoint against the merchant integration guide
 * issued with your credentials before switching payments.mode to 'live'.
 */
const cfg = () => ({
  merchantId: process.env.JAZZCASH_MERCHANT_ID,
  password: process.env.JAZZCASH_PASSWORD,
  salt: process.env.JAZZCASH_INTEGRITY_SALT,
  url: process.env.JAZZCASH_CHECKOUT_URL,
});

export function jazzcashSecureHash(fields: Record<string, string>, salt: string): string {
  const values = Object.keys(fields)
    .filter((k) => k.startsWith("pp_") && k !== "pp_SecureHash" && fields[k] !== "")
    .sort()
    .map((k) => fields[k]);
  return createHmac("sha256", salt).update([salt, ...values].join("&")).digest("hex").toUpperCase();
}

export const jazzcashProvider: PaymentProvider = {
  id: "jazzcash",
  label: "JazzCash",
  isConfigured: () => Object.values(cfg()).every(Boolean),
  async createCheckout(req) {
    const c = cfg();
    if (!c.merchantId || !c.password || !c.salt || !c.url) throw new PaymentConfigError("JazzCash credentials are not configured");
    const now = new Date();
    const stamp = (d: Date) => d.toISOString().replace(/[-:T]/g, "").slice(0, 14);
    const fields: Record<string, string> = {
      pp_Version: "1.1",
      pp_TxnType: "MWALLET",
      pp_Language: "EN",
      pp_MerchantID: c.merchantId,
      pp_Password: c.password,
      pp_TxnRefNo: req.paymentId.replace(/-/g, "").slice(0, 20),
      pp_Amount: String(Math.round(req.amount * 100)),
      pp_TxnCurrency: "PKR",
      pp_TxnDateTime: stamp(now),
      pp_TxnExpiryDateTime: stamp(new Date(now.getTime() + 30 * 60_000)),
      pp_BillReference: req.paymentId,
      pp_Description: req.description.slice(0, 100),
      pp_ReturnURL: req.returnUrl,
    };
    fields.pp_SecureHash = jazzcashSecureHash(fields, c.salt);
    return { redirectUrl: `${c.url}?${new URLSearchParams(fields).toString()}` };
  },
  async verifyWebhook(body) {
    const c = cfg();
    if (!c.salt) throw new PaymentConfigError("JazzCash credentials are not configured");
    const fields = Object.fromEntries(new URLSearchParams(body)) as Record<string, string>;
    const expected = jazzcashSecureHash(fields, c.salt);
    const got = (fields.pp_SecureHash ?? "").toUpperCase();
    if (got.length !== expected.length || !timingSafeEqual(Buffer.from(got), Buffer.from(expected))) {
      throw new WebhookSignatureError("Invalid JazzCash secure hash");
    }
    return {
      paymentId: fields.pp_BillReference,
      providerRef: fields.pp_TxnRefNo + ":" + (fields.pp_RetreivalReferenceNo ?? fields.pp_RetrievalReferenceNo ?? ""),
      amount: Number(fields.pp_Amount) / 100,
      outcome: fields.pp_ResponseCode === "000" ? "succeeded" : "failed",
      reason: fields.pp_ResponseMessage,
      raw: fields,
    };
  },
};

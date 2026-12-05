import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { serverEnv } from "@/lib/env";
import { PaymentConfigError, WebhookSignatureError, type PaymentProvider, type WebhookResult } from "./types";

/**
 * Clearly-labelled TEST gateway. It never moves money: payments it confirms
 * are stored with is_test = true, are excluded from revenue reports, and the
 * database refuses sandbox payments when payments.mode = 'live'.
 * The checkout page posts a webhook signed with PAYMENT_SANDBOX_SECRET so the
 * production webhook verification path is exercised end to end.
 */
function secret() {
  const s = serverEnv().PAYMENT_SANDBOX_SECRET;
  if (!s) throw new PaymentConfigError("PAYMENT_SANDBOX_SECRET is not set");
  return s;
}

export function signSandbox(body: string): string {
  return createHmac("sha256", secret()).update(body).digest("hex");
}

export const sandboxProvider: PaymentProvider = {
  id: "sandbox",
  label: "Sandbox (test mode — no real money)",
  isConfigured: () => Boolean(process.env.PAYMENT_SANDBOX_SECRET),
  async createCheckout(req) {
    secret();
    return { redirectUrl: `/payments/sandbox/${req.paymentId}?return=${encodeURIComponent(req.returnUrl)}` };
  },
  async verifyWebhook(body, headers): Promise<WebhookResult> {
    const sig = headers.get("x-sandbox-signature") ?? "";
    const expected = signSandbox(body);
    if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
      throw new WebhookSignatureError("Invalid sandbox signature");
    }
    const data = JSON.parse(body) as { paymentId: string; providerRef: string; amount: number; outcome: "succeeded" | "failed"; ts: number };
    if (Math.abs(Date.now() - data.ts) > 5 * 60_000) throw new WebhookSignatureError("Stale sandbox webhook");
    return { paymentId: data.paymentId, providerRef: data.providerRef, amount: data.amount, outcome: data.outcome, raw: data };
  },
};

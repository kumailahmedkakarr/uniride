export type ProviderId = "sandbox" | "easypaisa" | "jazzcash";

export interface CheckoutRequest {
  paymentId: string;
  amount: number;
  description: string;
  payerEmail: string;
  returnUrl: string;
}

export interface WebhookResult {
  paymentId: string;
  providerRef: string;
  amount: number;
  outcome: "succeeded" | "failed";
  reason?: string;
  raw: Record<string, unknown>;
}

export interface PaymentProvider {
  id: ProviderId;
  label: string;
  /** True only when every credential this gateway needs is present. */
  isConfigured(): boolean;
  createCheckout(req: CheckoutRequest): Promise<{ redirectUrl: string }>;
  /** Must verify the gateway signature and throw on any mismatch. */
  verifyWebhook(body: string, headers: Headers): Promise<WebhookResult>;
}

export class PaymentConfigError extends Error {}
export class WebhookSignatureError extends Error {}

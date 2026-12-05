import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getProvider } from "./index";
import { PaymentConfigError, WebhookSignatureError } from "./types";

/**
 * Shared webhook pipeline: verify the gateway signature, then let the
 * database confirm the payment (idempotent, amount-checked, provider-checked).
 */
export async function handleWebhook(providerId: string, body: string, headers: Headers): Promise<{ status: number; result: string }> {
  const provider = getProvider(providerId);
  if (!provider) return { status: 404, result: "unknown_provider" };
  let event;
  try {
    event = await provider.verifyWebhook(body, headers);
  } catch (e) {
    if (e instanceof WebhookSignatureError) return { status: 401, result: "invalid_signature" };
    if (e instanceof PaymentConfigError) return { status: 503, result: "provider_not_configured" };
    return { status: 400, result: "bad_payload" };
  }
  const admin = supabaseAdmin();
  if (event.outcome === "failed") {
    const { error } = await admin.rpc("fail_gateway_payment", { p_payment_id: event.paymentId, p_provider: providerId, p_reason: event.reason ?? "Declined", p_payload: event.raw });
    return error ? { status: 500, result: error.message } : { status: 200, result: "failed_recorded" };
  }
  const { data, error } = await admin.rpc("confirm_gateway_payment", {
    p_payment_id: event.paymentId, p_provider: providerId, p_provider_ref: event.providerRef, p_amount: event.amount, p_payload: event.raw,
  });
  if (error) return { status: 409, result: error.message };
  return { status: 200, result: String(data) };
}

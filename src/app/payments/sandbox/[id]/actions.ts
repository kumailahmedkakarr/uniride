"use server";
import { getSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { signSandbox } from "@/lib/payments/sandbox";
import { handleWebhook } from "@/lib/payments/webhook";

/** Emits a signed sandbox webhook through the same verification pipeline real gateways use. */
export async function completeSandboxPayment(paymentId: string, outcome: "succeeded" | "failed"): Promise<{ error?: string }> {
  const s = await getSession();
  if (!s) return { error: "Please sign in again" };
  const supabase = await supabaseServer();
  const { data: p } = await supabase.from("payments").select("id, payer_id, amount, provider, status").eq("id", paymentId).maybeSingle();
  if (!p || p.payer_id !== s.userId || p.provider !== "sandbox") return { error: "Payment not found" };
  if (p.status !== "initiated") return { error: `Payment is already ${p.status}` };
  const body = JSON.stringify({ paymentId, providerRef: `SBX-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, amount: Number(p.amount), outcome, ts: Date.now() });
  const headers = new Headers({ "x-sandbox-signature": signSandbox(body) });
  const res = await handleWebhook("sandbox", body, headers);
  return res.status === 200 ? {} : { error: res.result };
}

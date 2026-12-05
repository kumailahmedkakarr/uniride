"use server";
import { supabaseServer } from "@/lib/supabase/server";
import { getSession } from "@/lib/auth/session";
import { availableProviders, getProvider } from "@/lib/payments";
import { pathBelongsTo } from "@/lib/security/files";
import { errorMessage } from "@/lib/format";

type Result = { redirectUrl?: string; error?: string; message?: string };

async function providerForMode(): Promise<{ id?: string; error?: string }> {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("admin_settings").select("value").eq("key", "payments.mode").maybeSingle();
  const mode = (data?.value === "live" ? "live" : "sandbox") as "live" | "sandbox";
  const list = availableProviders(mode);
  if (!list.length) return { error: mode === "sandbox" ? "Test payments are not configured (PAYMENT_SANDBOX_SECRET missing)." : "No live payment gateway is configured yet." };
  return { id: list[0].id };
}

async function checkout(paymentId: string, amount: number, providerId: string, description: string, returnPath: string): Promise<Result> {
  const s = await getSession();
  const provider = getProvider(providerId)!;
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? "";
  const { redirectUrl } = await provider.createCheckout({ paymentId, amount, description, payerEmail: s?.email ?? "", returnUrl: `${origin}${returnPath}` });
  return { redirectUrl };
}

export async function startVehiclePayment(vehicleId: string, method: "digital" | "bank_transfer" | "cash", receiptPath?: string): Promise<Result> {
  const s = await getSession();
  if (!s) return { error: "Please sign in again" };
  if (method !== "digital" && (!receiptPath || !pathBelongsTo(s.userId, receiptPath))) return { error: "Upload your payment receipt first" };
  let providerId = "manual";
  if (method === "digital") {
    const p = await providerForMode();
    if (p.error) return { error: p.error };
    providerId = p.id!;
  }
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("create_vehicle_registration_payment", {
    p_vehicle_id: vehicleId, p_method: method, p_provider: providerId, p_receipt_path: receiptPath ?? null,
  });
  if (error) return { error: errorMessage(error) };
  const res = data as { payment_id: string | null; amount: number; status: string };
  if (res.status === "waived") return { message: "No fee is due — your vehicle was submitted for review." };
  if (method !== "digital") return { message: "Receipt submitted. An administrator will verify the payment." };
  return checkout(res.payment_id!, res.amount, providerId, "URS vehicle registration fee", `/rider/vehicles/${vehicleId}`);
}

export async function startRidePayment(tripId: string, rideId: string): Promise<Result> {
  const p = await providerForMode();
  if (p.error) return { error: p.error };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("initiate_ride_payment", { p_trip_id: tripId, p_provider: p.id });
  if (error) return { error: errorMessage(error) };
  const res = data as { payment_id: string; amount: number };
  return checkout(res.payment_id, res.amount, p.id!, "URS ride fuel contribution", `/passenger/rides/${rideId}`);
}

export async function startCommissionPayment(commissionIds: string[]): Promise<Result> {
  if (!commissionIds.length) return { error: "Select at least one commission" };
  const p = await providerForMode();
  if (p.error) return { error: p.error };
  const supabase = await supabaseServer();
  const { data, error } = await supabase.rpc("initiate_commission_settlement", { p_commission_ids: commissionIds, p_provider: p.id });
  if (error) return { error: errorMessage(error) };
  const res = data as { payment_id: string; amount: number };
  return checkout(res.payment_id, res.amount, p.id!, "URS platform commission", "/rider/commission");
}

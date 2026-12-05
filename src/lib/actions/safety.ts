"use server";
import { supabaseServer } from "@/lib/supabase/server";
import { getSession } from "@/lib/auth/session";
import { sendSms, smsConfigured } from "@/lib/notifications/sms";
import { errorMessage } from "@/lib/format";

export async function raiseSos(input: { rideId?: string; lat?: number; lng?: number; message?: string }): Promise<{ summary?: string; error?: string }> {
  const s = await getSession();
  if (!s?.profile) return { error: "Please sign in again" };
  const lat = typeof input.lat === "number" && Math.abs(input.lat) <= 90 ? input.lat : null;
  const lng = typeof input.lng === "number" && Math.abs(input.lng) <= 180 ? input.lng : null;
  const supabase = await supabaseServer();
  const { error } = await supabase.rpc("raise_sos", { p_ride_id: input.rideId ?? null, p_lat: lat, p_lng: lng, p_message: input.message?.slice(0, 500) || null });
  if (error) return { error: errorMessage(error) };

  const { data: contacts } = await supabase.from("emergency_contacts").select("name, phone");
  const where = lat != null && lng != null ? ` Location: https://maps.google.com/?q=${lat},${lng}` : "";
  let texted = 0;
  if (smsConfigured()) {
    for (const c of contacts ?? []) {
      if (await sendSms(c.phone, `URS SOS: ${s.profile.full_name} raised an emergency alert.${where}`)) texted++;
    }
  }
  const parts = ["The university safety team has been alerted."];
  if (!contacts?.length) parts.push("You have no emergency contacts saved.");
  else if (!smsConfigured()) parts.push(`SMS is not configured, so your ${contacts.length} emergency contact(s) were NOT texted — call them directly.`);
  else parts.push(`${texted} of ${contacts.length} emergency contact(s) were texted.`);
  return { summary: parts.join(" ") };
}

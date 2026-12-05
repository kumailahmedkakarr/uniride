import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/misc";
import { EmergencyContacts } from "./emergency-contacts";

export async function EmergencyContactsPage() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [{ data: contacts }, { data: max }] = await Promise.all([
    supabase.from("emergency_contacts").select("id, name, phone, relationship").eq("profile_id", s.userId).order("created_at"),
    supabase.from("admin_settings").select("value").eq("key", "safety.max_emergency_contacts").maybeSingle(),
  ]);
  return (
    <>
      <PageHeader title="Emergency Contacts" description="These people are alerted by SMS with your live location when you press SOS (when SMS delivery is configured), and URS safety staff can see them during an active alert." />
      <EmergencyContacts userId={s.userId} contacts={contacts ?? []} max={Number(max?.value ?? 5)} />
    </>
  );
}

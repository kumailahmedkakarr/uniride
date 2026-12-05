import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { NotificationsList } from "@/components/shell/notifications-list";
import { Broadcast } from "./broadcast";

export const metadata = { title: "Notifications" };

export default async function AdminNotifications() {
  const s = await requireAdmin();
  const supabase = await supabaseServer();
  const { data: campuses } = await supabase.from("campuses").select("id, name").order("name");
  return (
    <NotificationsList extra={<Broadcast isSuperAdmin={s.isSuperAdmin} campuses={(campuses ?? []).filter((c) => s.isSuperAdmin || s.adminCampusIds.includes(c.id))} />} />
  );
}

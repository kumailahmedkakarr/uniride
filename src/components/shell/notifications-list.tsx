import { supabaseServer } from "@/lib/supabase/server";
import { dateTime } from "@/lib/format";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { MarkAllRead } from "./mark-all-read";
import { NotificationSettingsPanel } from "./notification-settings";
import { cn } from "@/lib/utils";

/** Shared by all three dashboards — RLS returns only the signed-in user's notifications. */
export async function NotificationsList({ title = "Notifications", extra }: { title?: string; extra?: React.ReactNode }) {
  const supabase = await supabaseServer();
  const { data } = await supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(100);
  const rows = (data ?? []) as { id: string; title: string; body: string; type: string; read_at: string | null; created_at: string }[];
  return (
    <div className="space-y-4">
      <PageHeader title={title} actions={rows.some((r) => !r.read_at) ? <MarkAllRead /> : undefined} />
      <NotificationSettingsPanel />
      {extra}
      {rows.length === 0 ? <EmptyState title="No notifications yet" description="Ride updates, rider arrival rings, and messages will appear here." /> : (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {rows.map((n) => (
            <li key={n.id} className={cn("flex gap-3 p-4", !n.read_at && "bg-emerald-50/40")}>
              <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : n.type === "sos" ? "bg-red-600" : "bg-emerald-600")} />
              <div className="min-w-0">
                <p className="font-medium text-slate-900">{n.title}</p>
                <p className="text-sm text-slate-600">{n.body}</p>
                <p className="mt-1 text-xs text-slate-400">{dateTime(n.created_at)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";

/** Unread count, live via Supabase Realtime (RLS limits events to the user's own rows). */
export function NotificationBell({ userId, href }: { userId: string; href: string }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const sb = supabaseBrowser();
    const load = async () => {
      const { count } = await sb.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
      setCount(count ?? 0);
    };
    load();
    const channel = sb
      .channel(`notif-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, load)
      .subscribe();
    return () => {
      sb.removeChannel(channel);
    };
  }, [userId]);
  return (
    <Link href={href} className="relative rounded-xl p-2 text-slate-600 hover:bg-slate-100" aria-label={`Notifications (${count} unread)`}>
      <Bell className="size-5" />
      {count > 0 && <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{count > 99 ? "99+" : count}</span>}
    </Link>
  );
}

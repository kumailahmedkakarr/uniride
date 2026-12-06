"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell, BellRing, VolumeX } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import {
  playNotificationChime,
  startArrivalRing,
  stopArrivalRing,
  subscribeRinging,
} from "@/lib/notifications/sound";

interface IncomingNotif {
  title?: string;
  body?: string;
  type?: string;
}

/** Unread count, live via Supabase Realtime + audible ring/chime alerts. */
export function NotificationBell({ userId, href }: { userId: string; href: string }) {
  const [count, setCount] = useState(0);
  const [ringing, setRinging] = useState(false);
  const [toast, setToast] = useState<{ title: string; body: string } | null>(null);

  useEffect(() => subscribeRinging(setRinging), []);

  useEffect(() => {
    const sb = supabaseBrowser();
    const load = async () => {
      const { count } = await sb.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
      setCount(count ?? 0);
    };
    load();
    const channel = sb
      .channel(`notif-${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        (payload) => {
          load();
          const row = payload.new as IncomingNotif | undefined;
          const text = `${row?.title ?? ""} ${row?.body ?? ""}`.toLowerCase();
          const isArrival =
            row?.type === "sos" ||
            /arriv|wait|here|pickup|started|at gate|outside|on the way/.test(text);
          if (isArrival) {
            startArrivalRing();
            setToast({
              title: row?.title ?? "Rider arrived at pickup",
              body: row?.body ?? "Your ride is waiting for you.",
            });
          } else {
            playNotificationChime();
          }
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        load,
      )
      .subscribe();
    return () => {
      sb.removeChannel(channel);
    };
  }, [userId]);

  return (
    <div className="relative flex items-center gap-1.5">
      {ringing && (
        <button
          type="button"
          onClick={() => {
            stopArrivalRing();
            setToast(null);
          }}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700"
        >
          <VolumeX className="size-3.5" />
          Stop ring
        </button>
      )}

      <Link
        href={href}
        className="relative rounded-xl p-2 text-slate-600 transition-colors hover:bg-slate-100"
        aria-label={`Notifications (${count} unread)`}
      >
        {ringing ? <BellRing className="size-5 text-emerald-600" /> : <Bell className="size-5" />}
        {count > 0 && (
          <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold tabular-nums text-white">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </Link>

      {toast && (
        <div
          role="alert"
          className="fixed right-4 top-16 z-[1300] w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-emerald-300 bg-slate-900 p-4 text-white shadow-xl"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-emerald-300">Arrival alert</p>
              <p className="mt-0.5 text-sm font-bold">{toast.title}</p>
              <p className="mt-0.5 text-xs text-slate-300">{toast.body}</p>
            </div>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                stopArrivalRing();
                setToast(null);
              }}
              className="flex-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Got it (Stop ring)
            </button>
            <Link
              href={href}
              onClick={() => {
                stopArrivalRing();
                setToast(null);
              }}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              View
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";

/** Re-renders the server component when rows in `table` change (Realtime respects RLS). */
export function LiveRefresh({ table, filter }: { table: string; filter?: string }) {
  const router = useRouter();
  useEffect(() => {
    const sb = supabaseBrowser();
    const ch = sb.channel(`live-${table}-${filter ?? "all"}`)
      .on("postgres_changes", { event: "*", schema: "public", table, ...(filter ? { filter } : {}) }, () => router.refresh())
      .subscribe();
    return () => { sb.removeChannel(ch); };
  }, [table, filter, router]);
  return null;
}

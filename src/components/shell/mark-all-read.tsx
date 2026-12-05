"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

export function MarkAllRead() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" size="sm" disabled={pending}
      onClick={() => start(async () => { await supabaseBrowser().from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null); router.refresh(); })}>
      Mark all as read
    </Button>
  );
}

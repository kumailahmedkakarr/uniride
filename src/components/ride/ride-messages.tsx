"use client";
import { useEffect, useRef, useState } from "react";
import { BellRing, Send, VolumeX } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage, timeOnly } from "@/lib/format";
import { playNotificationChime, startArrivalRing, stopArrivalRing, subscribeRinging } from "@/lib/notifications/sound";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Msg { id: string; sender_id: string; recipient_id: string; body: string; created_at: string }

/** In-app chat between a provider and a confirmed passenger (enforced by can_message() in RLS). */
export function RideMessages({ rideId, me, other, otherName }: { rideId: string; me: string; other: string; otherName: string }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ringing, setRinging] = useState(false);
  const [arrivalNotice, setArrivalNotice] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => subscribeRinging(setRinging), []);

  useEffect(() => {
    const sb = supabaseBrowser();
    const load = () => sb.from("ride_messages").select("*").eq("ride_id", rideId).or(`sender_id.eq.${other},recipient_id.eq.${other}`).order("created_at").limit(200)
      .then(({ data }) => setMsgs((data ?? []) as Msg[]));
    load();
    const ch = sb.channel(`msg-${rideId}-${other}`).on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "ride_messages", filter: `ride_id=eq.${rideId}` },
      (payload) => {
        load();
        const m = payload.new as Msg | undefined;
        if (m && m.sender_id === other) {
          if (/arriv|waiting|here at|outside|gate/i.test(m.body)) {
            startArrivalRing();
            setArrivalNotice(`${otherName}: ${m.body}`);
          } else {
            playNotificationChime();
          }
        }
      },
    ).subscribe();
    return () => { sb.removeChannel(ch); };
  }, [rideId, other, otherName]);

  // Braces matter: newer browsers return a Promise from scrollIntoView, which React would treat as a cleanup.
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [msgs.length]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      {arrivalNotice && (
        <div className="flex items-center justify-between gap-2 border-b border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
          <span className="flex items-center gap-1.5">
            <BellRing className="size-3.5 shrink-0 text-emerald-700" />
            {arrivalNotice}
          </span>
          {ringing && (
            <button
              type="button"
              onClick={() => { stopArrivalRing(); setArrivalNotice(null); }}
              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-700 px-2 py-1 text-[11px] font-semibold text-white"
            >
              <VolumeX className="size-3" />Stop ring
            </button>
          )}
        </div>
      )}
      <div className="max-h-64 space-y-2 overflow-y-auto p-3">
        {msgs.length === 0 && <p className="text-center text-xs text-slate-400">No messages with {otherName} yet.</p>}
        {msgs.map((m) => (
          <div key={m.id} className={cn("max-w-[80%] rounded-2xl px-3 py-2 text-sm", m.sender_id === me ? "ml-auto bg-emerald-600 text-white" : "bg-slate-100 text-slate-900")}>
            {m.body}<div className={cn("text-[10px]", m.sender_id === me ? "text-emerald-100" : "text-slate-400")}>{timeOnly(m.created_at)}</div>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form className="flex gap-2 border-t border-slate-100 p-2" onSubmit={async (e) => {
        e.preventDefault();
        const body = text.trim();
        if (!body) return;
        const { error } = await supabaseBrowser().from("ride_messages").insert({ ride_id: rideId, sender_id: me, recipient_id: other, body: body.slice(0, 1000) });
        if (error) return setError(errorMessage(error));
        setText(""); setError(null);
      }}>
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message ${otherName}`} maxLength={1000} aria-label="Message" />
        <Button size="icon" aria-label="Send"><Send /></Button>
      </form>
      {error && <p className="px-3 pb-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}

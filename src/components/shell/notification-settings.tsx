"use client";
import { useEffect, useState } from "react";
import { BellRing, Smartphone, Volume2, VolumeX } from "lucide-react";
import {
  DEFAULT_NOTIF_PREFS,
  getNotifPrefs,
  playNotificationChime,
  saveNotifPrefs,
  startArrivalRing,
  stopArrivalRing,
  subscribeRinging,
  type NotificationPrefs,
} from "@/lib/notifications/sound";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function NotificationSettingsPanel({ compact = false }: { compact?: boolean }) {
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_NOTIF_PREFS);
  const [ringing, setRinging] = useState(false);

  useEffect(() => {
    setPrefs(getNotifPrefs());
    const unsub = subscribeRinging(setRinging);
    const onPrefs = (e: Event) => {
      const detail = (e as CustomEvent<NotificationPrefs>).detail;
      if (detail) setPrefs(detail);
    };
    window.addEventListener("urs:notif-prefs", onPrefs);
    return () => {
      unsub();
      window.removeEventListener("urs:notif-prefs", onPrefs);
    };
  }, []);

  const update = (patch: Partial<NotificationPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveNotifPrefs(next);
  };

  return (
    <div className={cn("min-w-0 max-w-full overflow-hidden rounded-2xl border border-slate-200/90 bg-white", compact ? "p-4" : "p-5")}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-bold text-slate-900">Notification &amp; Arrival Ring Settings</h2>
          <p className="text-xs text-slate-500">
            Ring automatically when your bike or car arrives and is waiting at pickup.
          </p>
        </div>
        {ringing ? (
          <Button type="button" size="sm" variant="destructive" className="shrink-0" onClick={stopArrivalRing}>
            <VolumeX className="size-4" />
            Stop ring
          </Button>
        ) : (
          <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={() => startArrivalRing(true)}>
            <BellRing className="size-4 text-emerald-600" />
            Test arrival ring
          </Button>
        )}
      </div>

      <div className="mt-3.5 divide-y divide-slate-100 text-sm">
        <ToggleRow
          icon={BellRing}
          title="Ring when rider arrives or is waiting"
          hint="Plays a repeating chime until you tap Stop or confirm pickup"
          checked={prefs.ringOnArrival}
          onChange={(v) => update({ ringOnArrival: v })}
        />
        <ToggleRow
          icon={Volume2}
          title="Notification sound alerts"
          hint="Chimes on ride acceptance, new messages, and status updates"
          checked={prefs.soundEnabled}
          onChange={(v) => {
            update({ soundEnabled: v });
            if (v) playNotificationChime({ ...prefs, soundEnabled: true });
          }}
        />
        <ToggleRow
          icon={Smartphone}
          title="Vibrate on arrival"
          hint="Triggers haptic vibration on supported phones"
          checked={prefs.vibrate}
          onChange={(v) => update({ vibrate: v })}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
          <div className="min-w-0 flex-1">
            <p className="font-medium text-slate-900">Ring volume</p>
            <p className="text-xs text-slate-500">Use Loud outdoors near busy campus gates</p>
          </div>
          <div className="inline-flex shrink-0 rounded-xl bg-slate-100 p-1">
            {(
              [
                { loud: false, label: "Normal" },
                { loud: true, label: "Loud" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => update({ loud: opt.loud })}
                className={cn(
                  "rounded-lg px-3 py-1 text-xs font-semibold transition-colors",
                  prefs.loud === opt.loud ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ToggleRow({
  icon: Icon,
  title,
  hint,
  checked,
  onChange,
}: {
  icon: typeof BellRing;
  title: string;
  hint: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-3 first:pt-0">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-slate-900">{title}</p>
          <p className="text-xs text-slate-500">{hint}</p>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-150",
          checked ? "bg-emerald-600" : "bg-slate-300",
        )}
      >
        <span
          className={cn(
            "inline-block size-5 rounded-full bg-white shadow-xs transition-transform duration-150",
            checked ? "translate-x-5" : "translate-x-0.5",
          )}
        />
      </button>
    </label>
  );
}

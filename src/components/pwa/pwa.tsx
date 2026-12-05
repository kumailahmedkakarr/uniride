"use client";
import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/** Registers the service worker and offers "Install app" on PC (Chrome/Edge) and Android; shows the Add-to-Home-Screen hint on iPhone. */
export function PwaSupport() {
  const [deferred, setDeferred] = useState<BIPEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    }
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone;
    if (standalone || localStorage.getItem("urs-install-dismissed")) return;
    const onPrompt = (e: Event) => { e.preventDefault(); setDeferred(e as BIPEvent); setHidden(false); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    if (/iphone|ipad|ipod/i.test(navigator.userAgent)) { setIos(true); setHidden(false); }
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (hidden) return null;
  const dismiss = () => { localStorage.setItem("urs-install-dismissed", "1"); setHidden(true); };
  return (
    <div role="dialog" aria-label="Install URS" className="fixed inset-x-3 bottom-20 z-50 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-slate-900 p-3 text-sm text-white shadow-xl md:bottom-4">
      <img src="/icons/icon-192.png" alt="" className="size-10 rounded-xl" />
      <div className="flex-1">
        <p className="font-semibold">Install the URS app</p>
        <p className="text-slate-300">{ios ? <>Tap <Share className="inline size-4" /> then “Add to Home Screen”.</> : "Faster access, full screen, works on PC and phone."}</p>
      </div>
      {!ios && deferred && (
        <button className="flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 font-semibold" onClick={async () => {
          await deferred.prompt();
          await deferred.userChoice;
          setDeferred(null); setHidden(true);
        }}><Download className="size-4" />Install</button>
      )}
      <button aria-label="Dismiss" onClick={dismiss} className="p-1 text-slate-400"><X className="size-4" /></button>
    </div>
  );
}

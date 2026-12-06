"use client";
import { useEffect, useState } from "react";
import { AppLogo } from "./app-logo";
import { cn } from "@/lib/utils";

const SPLASH_KEY = "urs.splash.shown.v1";
let shownInRuntime = false;

export function SplashScreen() {
  const [phase, setPhase] = useState<"visible" | "fading" | "hidden">(() =>
    shownInRuntime ? "hidden" : "visible",
  );

  useEffect(() => {
    try {
      if (shownInRuntime || window.sessionStorage.getItem(SPLASH_KEY) === "1") {
        shownInRuntime = true;
        setPhase("hidden");
        return;
      }
      window.sessionStorage.setItem(SPLASH_KEY, "1");
    } catch {
      // ignore sessionStorage restrictions
    }
    shownInRuntime = true;

    const fadeTimer = window.setTimeout(() => setPhase("fading"), 1050);
    const doneTimer = window.setTimeout(() => setPhase("hidden"), 1500);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  if (phase === "hidden") return null;

  return (
    <div
      aria-label="University Ride Sharing splash screen"
      onClick={() => setPhase("fading")}
      className={cn(
        "fixed inset-0 z-[2000] flex flex-col items-center justify-center bg-[#0B1F46] px-6 text-white transition-opacity duration-400 ease-out",
        phase === "fading" ? "pointer-events-none opacity-0" : "opacity-100",
      )}
    >
      {/* Subtle radial navy-gold ambiance */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(229,170,36,0.14)_0%,rgba(11,31,70,0)_62%)]"
      />

      <div className="relative z-10 flex animate-[brand-fade-in_0.45s_ease-out_both] flex-col items-center text-center">
        <div className="rounded-3xl border border-[#E5AA24]/40 bg-white p-3 shadow-2xl">
          <AppLogo variant="full" size="xl" />
        </div>

        <h1 className="mt-6 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
          University Ride Sharing
        </h1>
        <p className="mt-2 font-display text-sm font-semibold tracking-wide text-[#E5AA24] sm:text-base">
          Share Your Route. Split Your Fuel.
        </p>

        <div className="mt-7 flex items-center gap-2 text-xs text-slate-300">
          <span className="size-3.5 animate-spin rounded-full border-2 border-[#E5AA24]/30 border-t-[#E5AA24]" />
          <span>Initializing campus mobility…</span>
        </div>
      </div>
    </div>
  );
}

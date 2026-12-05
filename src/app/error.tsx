"use client";
import Link from "next/link";
import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Friendly fallback for unexpected errors. Details stay in the server logs, never on screen. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="grid min-h-dvh place-items-center bg-slate-50 px-4">
      <div className="max-w-md text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-amber-100 text-amber-700"><AlertTriangle className="size-6" /></span>
        <h1 className="mt-4 text-2xl font-bold">Something went wrong</h1>
        <p className="mt-2 text-sm text-slate-600">Please try again. If it keeps happening, contact the URS office{error.digest ? ` and mention code ${error.digest}` : ""}.</p>
        <div className="mt-6 flex justify-center gap-2">
          <Button onClick={reset}>Try again</Button>
          <Button asChild variant="outline"><Link href="/dashboard">My dashboard</Link></Button>
        </div>
        <p className="mt-6 text-xs text-slate-500">In an emergency call 15 (Police) or 1122 (Rescue).</p>
      </div>
    </div>
  );
}

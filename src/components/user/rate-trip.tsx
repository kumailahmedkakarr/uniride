"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function RateTrip({ tripId, label, askSafety }: { tripId: string; label: string; askSafety: boolean }) {
  const router = useRouter();
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState("");
  const [safe, setSafe] = useState<boolean | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <p className="text-sm font-medium">{label}</p>
      <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Score">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={score === n} aria-label={`${n} stars`} onClick={() => setScore(n)}>
            <Star className={cn("size-6", n <= score ? "fill-amber-400 text-amber-400" : "text-slate-300")} />
          </button>
        ))}
      </div>
      {askSafety && (
        <div className="mt-2 flex gap-3 text-sm"><span>Helmet / seat belt provided and used?</span>
          <label><input type="radio" name={`s-${tripId}`} onChange={() => setSafe(true)} /> Yes</label>
          <label><input type="radio" name={`s-${tripId}`} onChange={() => setSafe(false)} /> No</label></div>
      )}
      <div className="mt-2 flex gap-2">
        <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Comment (optional)" maxLength={500} />
        <Button size="sm" disabled={pending || score === 0} onClick={() => start(async () => {
          const { error } = await supabaseBrowser().rpc("submit_rating", { p_trip_id: tripId, p_score: score, p_comment: comment || null, p_safety_compliant: safe });
          if (error) return setErr(errorMessage(error));
          router.refresh();
        })}>Submit</Button>
      </div>
      {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
    </div>
  );
}

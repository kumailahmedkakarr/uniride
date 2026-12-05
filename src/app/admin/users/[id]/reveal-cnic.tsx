"use client";
import { useState, useTransition } from "react";
import { Eye } from "lucide-react";
import { revealCnic } from "@/lib/actions/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function RevealCnic({ profileId }: { profileId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (result) return <p className="rounded-xl bg-amber-50 p-3 font-mono text-sm">CNIC: {result} <span className="ml-2 font-sans text-xs text-amber-800">(this view was audit-logged)</span></p>;
  if (!open) return <Button variant="outline" size="sm" onClick={() => setOpen(true)}><Eye />Reveal full CNIC</Button>;
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await revealCnic(profileId, reason); if (r.error) setError(r.error); else setResult(r.cnic!); }); }}>
      <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (logged), e.g. police verification request #12" className="max-w-md" />
      <Button size="sm" disabled={pending}>Reveal</Button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </form>
  );
}

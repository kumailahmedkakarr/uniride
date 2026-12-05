"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { startCommissionPayment } from "@/lib/actions/payments";
import { dateOnly, errorMessage, pkr } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { FileUpload } from "@/components/forms/file-upload";

type Item = { id: string; amount: number; due_at: string | null; overdue: boolean; label: string; disputed: boolean };

export function CommissionActions({ items, walletBalance, userId }: { items: Item[]; walletBalance: number; userId: string }) {
  const router = useRouter();
  const [sel, setSel] = useState<Set<string>>(new Set(items.map((i) => i.id)));
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const total = items.filter((i) => sel.has(i.id)).reduce((a, i) => a + i.amount, 0);
  const ids = [...sel];

  return (
    <div className="space-y-3">
      <ul className="divide-y rounded-xl border">
        {items.map((i) => (
          <li key={i.id} className="flex items-center gap-3 px-3 py-2 text-sm">
            <input type="checkbox" className="size-4 accent-emerald-600" checked={sel.has(i.id)} aria-label={`Select ${i.label}`}
              onChange={(e) => { const n = new Set(sel); if (e.target.checked) n.add(i.id); else n.delete(i.id); setSel(n); }} />
            <span className="flex-1">{i.label}<span className={`block text-xs ${i.overdue ? "text-red-600" : "text-slate-500"}`}>{i.overdue ? "Overdue since" : "Due"} {dateOnly(i.due_at)}</span></span>
            <span className="font-medium">{pkr(i.amount, { decimals: true })}</span>
            {!i.disputed && <DisputeButton commissionId={i.id} userId={userId} />}
          </li>
        ))}
      </ul>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-sm">Selected: <b>{pkr(total, { decimals: true })}</b></span>
        <Button variant="outline" disabled={pending || !ids.length || walletBalance < total} title={walletBalance < total ? "Insufficient wallet balance" : undefined}
          onClick={() => start(async () => {
            const { error } = await supabaseBrowser().rpc("settle_commissions_from_wallet", { p_commission_ids: ids });
            setMsg(error ? { tone: "error", text: errorMessage(error) } : { tone: "success", text: "Settled from your wallet." });
            router.refresh();
          })}>Pay from wallet</Button>
        <Button disabled={pending || !ids.length} onClick={() => start(async () => {
          const r = await startCommissionPayment(ids);
          if (r.error) return setMsg({ tone: "error", text: r.error });
          if (r.redirectUrl) window.location.href = r.redirectUrl;
        })}>Pay online</Button>
      </div>
      <p className="text-xs text-slate-500">You can also pay at the URS office; an administrator then records the settlement against these items.</p>
    </div>
  );
}

function DisputeButton({ commissionId, userId }: { commissionId: string; userId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [evidence, setEvidence] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="ghost">Dispute</Button></DialogTrigger>
      <DialogContent title="Dispute this commission" description="While a dispute is open the amount never counts towards suspension. An administrator will review it.">
        <div className="space-y-3">
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What is wrong? (at least 10 characters)" rows={4} maxLength={1000} />
          <FileUpload bucket="payment-receipts" userId={userId} prefix="dispute" label="Evidence (optional)" done={Boolean(evidence)} onUploaded={(p) => { setEvidence(p); }} />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button className="w-full" disabled={pending || reason.trim().length < 10} onClick={() => start(async () => {
            const { error } = await supabaseBrowser().rpc("open_commission_dispute", { p_commission_id: commissionId, p_reason: reason, p_evidence_path: evidence });
            if (error) return setError(errorMessage(error));
            setOpen(false); router.refresh();
          })}>Submit dispute</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage, pkr, dateOnly } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";

/** Admin records a verified offline settlement for selected commissions. */
export function SettleDues({ providerId, items }: { providerId: string; items: { id: string; commission_amount: number; status: string; due_at: string | null }[] }) {
  const router = useRouter();
  const [sel, setSel] = useState<Set<string>>(new Set(items.filter((i) => i.status === "outstanding").map((i) => i.id)));
  const [method, setMethod] = useState("cash");
  const [ref, setRef] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const total = items.filter((i) => sel.has(i.id)).reduce((a, i) => a + Number(i.commission_amount), 0);
  return (
    <div className="space-y-2">
      <ul className="space-y-1 text-sm">
        {items.map((i) => (
          <li key={i.id} className="flex items-center gap-2">
            <input type="checkbox" checked={sel.has(i.id)} aria-label="Select commission"
              onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(i.id); else n.delete(i.id); return n; })} />
            <span className="flex-1">{pkr(i.commission_amount, { decimals: true })} · due {dateOnly(i.due_at)}</span>
            <StatusBadge status={i.status} />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Select value={method} onChange={(e) => setMethod(e.target.value)} className="w-40" aria-label="Method"><option value="cash">Cash received</option><option value="bank_transfer">Bank transfer</option></Select>
        <Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Receipt / reference no." className="w-56" />
        <Button size="sm" disabled={pending || sel.size === 0} onClick={() => start(async () => {
          setError(null);
          const { error } = await supabaseBrowser().rpc("admin_record_commission_settlement", { p_provider_id: providerId, p_commission_ids: [...sel], p_method: method, p_reference: ref });
          if (error) return setError(errorMessage(error));
          router.refresh();
        })}>Record settlement of {pkr(total, { decimals: true })}</Button>
      </div>
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
    </div>
  );
}

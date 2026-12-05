"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { errorMessage, pkr } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function FeeEditor({ category, name, current, disabled }: { category: string; name: string; current: number; disabled?: boolean }) {
  const router = useRouter();
  const [v, setV] = useState(String(current));
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => {
      e.preventDefault();
      const amount = Number(v);
      if (!Number.isFinite(amount) || amount < 0) return setErr("Enter a valid amount");
      if (!confirm(`Set ${name} registration fee to ${pkr(amount)} for future registrations?`)) return;
      start(async () => {
        const { error } = await supabaseBrowser().rpc("admin_set_vehicle_fee", { p_category: category, p_amount: amount });
        setErr(error ? errorMessage(error) : null);
        router.refresh();
      });
    }}>
      <span className="w-28 font-medium">{name}</span>
      <span className="text-sm text-slate-500">Rs.</span>
      <Input className="w-32" value={v} onChange={(e) => setV(e.target.value)} inputMode="decimal" disabled={disabled} aria-label={`${name} fee`} />
      <Button size="sm" variant="outline" disabled={disabled || pending}>Update fee</Button>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </form>
  );
}

export function CategoryEditor({ category, disabled }: { category: { code: string; name: string; default_mileage_kmpl: number; max_passengers: number; is_active: boolean }; disabled?: boolean }) {
  const router = useRouter();
  const [mileage, setMileage] = useState(String(category.default_mileage_kmpl));
  const [maxP, setMaxP] = useState(String(category.max_passengers));
  const [active, setActive] = useState(category.is_active);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3" onSubmit={(e) => {
      e.preventDefault();
      const m = Number(mileage), p = Number(maxP);
      if (!(m > 0 && m <= 120)) return setErr("Mileage must be 1–120 km/L");
      if (!(Number.isInteger(p) && p >= 1 && p <= 8)) return setErr("Passengers must be 1–8");
      start(async () => {
        const { error } = await supabaseBrowser().from("vehicle_categories").update({ default_mileage_kmpl: m, max_passengers: p, is_active: active }).eq("code", category.code);
        setErr(error ? errorMessage(error) : null);
        router.refresh();
      });
    }}>
      <span className="w-24 font-medium">{category.name}</span>
      <label className="text-xs text-slate-500">km/L <Input className="w-20" value={mileage} onChange={(e) => setMileage(e.target.value)} disabled={disabled} /></label>
      <label className="text-xs text-slate-500">Max passengers <Input className="w-16" value={maxP} onChange={(e) => setMaxP(e.target.value)} disabled={disabled} /></label>
      <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} disabled={disabled} /> Active</label>
      <Button size="sm" variant="outline" disabled={disabled || pending}>Save</Button>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </form>
  );
}

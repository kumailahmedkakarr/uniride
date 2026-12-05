import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, pkr } from "@/lib/format";
import { PageHeader, StatCard } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { PayoutForm } from "./payout-form";

export const metadata = { title: "Wallet" };

export default async function Wallet() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [{ data: wallet }, { data: payouts }] = await Promise.all([
    supabase.from("wallets").select("balance, updated_at").eq("profile_id", s.userId).maybeSingle(),
    supabase.from("payout_requests").select("id, amount, destination, status, reference, created_at, processed_at").eq("provider_id", s.userId).order("created_at", { ascending: false }),
  ]);
  const open = (payouts ?? []).find((p) => p.status === "requested");
  return (
    <>
      <PageHeader title="Wallet" description="Digital passenger contributions (after platform commission) are credited here. Cash contributions are paid to you directly and never pass through the wallet." />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="Available balance" value={pkr(wallet?.balance ?? 0, { decimals: true })} hint={wallet?.updated_at ? `Updated ${dateTime(wallet.updated_at)}` : undefined} />
        <StatCard label="Payout in progress" value={open ? pkr(open.amount, { decimals: true }) : "—"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Request a payout</CardTitle><CardDescription>Paid by URS finance to your Easypaisa/JazzCash number or bank account. Minimum Rs. 100.</CardDescription></CardHeader>
          <CardContent>{open ? <p className="text-sm text-slate-600">You already have a payout request being processed.</p> : <PayoutForm balance={Number(wallet?.balance ?? 0)} />}</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Payout history</CardTitle></CardHeader>
          <CardContent>
            {(payouts ?? []).length === 0 ? <p className="text-sm text-slate-500">No payouts yet.</p> : (
              <ul className="divide-y text-sm">{(payouts ?? []).map((p) => (
                <li key={p.id} className="flex items-center justify-between py-2"><span>{pkr(p.amount, { decimals: true })} → {p.destination}<span className="block text-xs text-slate-500">{dateTime(p.created_at)}{p.reference ? ` · Ref ${p.reference}` : ""}</span></span><StatusBadge status={p.status} /></li>))}</ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

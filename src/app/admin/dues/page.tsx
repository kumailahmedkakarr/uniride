import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { pkr } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Card, CardContent } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { RpcButton } from "@/components/ui/rpc-button";
import { SettleDues } from "@/components/admin/settle-dues";

export const metadata = { title: "Outstanding dues" };

export default async function DuesPage() {
  const s = await requireAdmin();
  const supabase = await supabaseServer();
  const [{ data }, { data: grace }] = await Promise.all([
    supabase.from("commissions").select("id, provider_id, commission_amount, status, due_at, profiles(full_name, phone, provider_status)").in("status", ["outstanding", "disputed"]).order("due_at"),
    supabase.from("admin_settings").select("value").eq("key", "commission.grace_days").maybeSingle(),
  ]);
  const graceMs = Number(grace?.value ?? 0) * 86_400_000;
  const rows = (data ?? []) as unknown as { id: string; provider_id: string; commission_amount: number; status: string; due_at: string | null; profiles: { full_name: string; phone: string; provider_status: string } }[];
  const byProvider = new Map<string, typeof rows>();
  rows.forEach((r) => byProvider.set(r.provider_id, [...(byProvider.get(r.provider_id) ?? []), r]));
  const now = Date.now();
  const providers = [...byProvider.entries()].map(([id, items]) => ({
    id, items, profile: items[0].profiles,
    total: items.reduce((a, i) => a + Number(i.commission_amount), 0),
    overdue: items.filter((i) => i.status === "outstanding" && i.due_at && new Date(i.due_at).getTime() + graceMs < now).reduce((a, i) => a + Number(i.commission_amount), 0),
  })).sort((a, b) => b.overdue - a.overdue || b.total - a.total);

  return (
    <>
      <PageHeader title="Driver Outstanding Dues" description="Cash-ride commission liabilities. Suspension applies only to verified, undisputed amounts past the grace period."
        actions={s.isSuperAdmin ? <RpcButton fn="enforce_commission_rules" args={{}} label="Run reminders & enforcement now" variant="outline" successMessage="Enforcement run complete" /> : undefined} />
      {providers.length === 0 ? <EmptyState title="No outstanding commission" description="All providers are settled." /> : (
        <div className="space-y-3">
          {providers.map((p) => (
            <Card key={p.id}>
              <CardContent className="grid gap-4 pt-5 md:grid-cols-[260px_1fr]">
                <div>
                  <Link className="font-semibold hover:underline" href={`/admin/users/${p.id}`}>{p.profile.full_name}</Link>
                  <p className="text-sm text-slate-500">{p.profile.phone}</p>
                  <p className="mt-2 text-2xl font-bold">{pkr(p.total, { decimals: true })}</p>
                  {p.overdue > 0 && <Badge tone="red">Overdue beyond grace: {pkr(p.overdue, { decimals: true })}</Badge>}
                  <div className="mt-2"><StatusBadge status={p.profile.provider_status} /></div>
                </div>
                <SettleDues providerId={p.id} items={p.items} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

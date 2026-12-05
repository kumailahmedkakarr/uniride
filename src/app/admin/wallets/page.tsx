import { requireAdmin } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, pkr } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { RpcButton } from "@/components/ui/rpc-button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

export const metadata = { title: "Wallets" };

export default async function WalletsAdmin() {
  await requireAdmin();
  const supabase = await supabaseServer();
  const [{ data: wallets }, { data: payouts }] = await Promise.all([
    supabase.from("wallets").select("profile_id, balance, updated_at, profiles(full_name, email)").neq("balance", 0).order("balance", { ascending: false }).limit(200),
    supabase.from("payout_requests").select("*, profiles!payout_requests_provider_id_fkey(full_name)").order("created_at", { ascending: false }).limit(100),
  ]);
  const w = (wallets ?? []) as unknown as { profile_id: string; balance: number; updated_at: string; profiles: { full_name: string; email: string } }[];
  const p = (payouts ?? []) as unknown as { id: string; amount: number; destination: string; status: string; reference: string | null; created_at: string; profiles: { full_name: string } }[];
  return (
    <>
      <PageHeader title="Wallet Management" description="Wallet balances are derived from the immutable ledger. Pay out to the provider's account, then record the bank/wallet reference." />
      <Card className="mb-4">
        <CardHeader><CardTitle>Payout requests</CardTitle></CardHeader>
        <CardContent>
          {p.length === 0 ? <p className="text-sm text-slate-500">No payout requests.</p> : (
            <Table><THead><tr><TH>Requested</TH><TH>Provider</TH><TH>Amount</TH><TH>Destination</TH><TH>Status</TH><TH /></tr></THead>
              <TBody>{p.map((r) => (
                <TR key={r.id}><TD>{dateTime(r.created_at)}</TD><TD>{r.profiles.full_name}</TD><TD>{pkr(r.amount, { decimals: true })}</TD><TD className="text-xs">{r.destination}</TD>
                  <TD><StatusBadge status={r.status} />{r.reference && <div className="font-mono text-xs">{r.reference}</div>}</TD>
                  <TD>{r.status === "requested" && <div className="flex gap-2">
                    <RpcButton size="sm" fn="admin_process_payout" args={{ p_payout_id: r.id, p_paid: true }} reasonArg="p_reference" reasonLabel="Transfer reference" label="Mark paid" />
                    <RpcButton size="sm" variant="outline" fn="admin_process_payout" args={{ p_payout_id: r.id, p_paid: false }} reasonArg="p_reference" reasonLabel="Reason" label="Reject" />
                  </div>}</TD></TR>
              ))}</TBody></Table>
          )}
        </CardContent>
      </Card>
      {w.length === 0 ? <EmptyState title="No wallet balances" /> : (
        <div className="rounded-2xl border border-slate-200 bg-white">
          <Table><THead><tr><TH>Provider</TH><TH>Balance</TH><TH>Last movement</TH></tr></THead>
            <TBody>{w.map((x) => <TR key={x.profile_id}><TD>{x.profiles.full_name}<div className="text-xs text-slate-500">{x.profiles.email}</div></TD><TD className="font-semibold">{pkr(x.balance, { decimals: true })}</TD><TD>{dateTime(x.updated_at)}</TD></TR>)}</TBody>
          </Table>
        </div>
      )}
    </>
  );
}

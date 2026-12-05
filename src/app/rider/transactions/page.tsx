import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { dateTime, humanize, pkr } from "@/lib/format";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Card } from "@/components/ui/card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/table";

export const metadata = { title: "Transactions" };

export default async function Transactions() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const { data } = await supabase.from("transactions").select("id, account, amount, entry_type, description, created_at").eq("profile_id", s.userId).order("created_at", { ascending: false }).limit(300);
  return (
    <>
      <PageHeader title="Transaction History" description="Your immutable ledger entries. Corrections appear as new reversing entries, never as edits." />
      {(data ?? []).length === 0 ? <EmptyState title="No transactions yet" /> : (
        <Card className="overflow-hidden">
          <Table>
            <THead><TR><TH>Date</TH><TH>Description</TH><TH>Account</TH><TH className="text-right">Amount</TH></TR></THead>
            <TBody>{(data ?? []).map((t) => (
              <TR key={t.id}>
                <TD className="whitespace-nowrap">{dateTime(t.created_at)}</TD>
                <TD>{t.description}<span className="block text-xs text-slate-500">{humanize(t.entry_type)}</span></TD>
                <TD>{t.account === "provider_wallet" ? "Wallet" : t.account === "provider_commission_payable" ? "Commission owed" : humanize(t.account)}</TD>
                <TD className={`text-right font-medium ${Number(t.amount) < 0 ? "text-red-600" : "text-emerald-700"}`}>{Number(t.amount) > 0 ? "+" : ""}{pkr(t.amount, { decimals: true })}</TD>
              </TR>))}
            </TBody>
          </Table>
        </Card>
      )}
    </>
  );
}

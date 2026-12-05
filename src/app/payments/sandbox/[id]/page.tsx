import { notFound, redirect } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { humanize, pkr } from "@/lib/format";
import { SandboxActions } from "./sandbox-actions";

export const metadata = { title: "Test payment" };

/** Clearly-labelled sandbox checkout. Only the payer can open it; it never moves money. */
export default async function SandboxCheckout({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ return?: string }> }) {
  const s = await requireSession();
  const { id } = await params;
  const { return: ret } = await searchParams;
  const supabase = await supabaseServer();
  const { data: p } = await supabase.from("payments").select("id, payer_id, amount, purpose, status, provider").eq("id", id).maybeSingle();
  if (!p || p.payer_id !== s.userId || p.provider !== "sandbox") notFound();
  const back = ret && ret.startsWith(process.env.NEXT_PUBLIC_APP_URL ?? "") ? ret.slice((process.env.NEXT_PUBLIC_APP_URL ?? "").length) || "/dashboard" : "/dashboard";
  if (p.status !== "initiated") redirect(back);
  return (
    <div className="flex min-h-dvh items-center justify-center bg-violet-50 px-4">
      <div className="w-full max-w-md rounded-3xl border-2 border-dashed border-violet-400 bg-white p-8 text-center shadow-sm">
        <FlaskConical className="mx-auto size-10 text-violet-600" />
        <p className="mt-3 inline-block rounded-full bg-violet-600 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white">Sandbox · Test mode</p>
        <h1 className="mt-4 text-xl font-bold">No real money will move</h1>
        <p className="mt-2 text-sm text-slate-600">This simulates the gateway for the pilot. The payment will be stored as a TEST payment and excluded from revenue.</p>
        <p className="mt-6 text-3xl font-bold">{pkr(p.amount, { decimals: true })}</p>
        <p className="text-sm text-slate-500">{humanize(p.purpose)}</p>
        <SandboxActions paymentId={p.id} back={back} />
      </div>
    </div>
  );
}

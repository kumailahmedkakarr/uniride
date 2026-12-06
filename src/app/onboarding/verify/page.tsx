import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { StatusBadge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/misc";
import { BrandHeader } from "@/components/brand/brand-header";
import { VerifyForm } from "./verify-form";

export const metadata = { title: "Verify your identity" };

export default async function VerifyPage() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const { data: docs } = await supabase.from("identity_documents").select("doc_type, status, created_at").order("created_at", { ascending: false });
  const p = s.profile;
  return (
    <div className="min-h-dvh bg-[#F5F7FB] px-4 py-8 sm:py-10">
      <div className="mx-auto max-w-2xl space-y-6">
        <BrandHeader subtitle="Identity Verification" />
        <div className="flex items-center justify-between">
          <h1 className="font-display text-2xl font-bold text-[#0B1F46]">Identity verification</h1>
          <StatusBadge status={p.verification_status} />
        </div>
        {p.verification_status === "verified" && (
          <Alert tone="success" title="You are verified">
            You can book rides as a passenger and register a bike or car as a rider.{" "}
            <Link className="font-semibold underline" href="/passenger">Book a ride</Link>{" · "}
            <Link className="font-semibold underline" href="/rider/vehicles/new">Register bike / car</Link>
          </Alert>
        )}
        {p.verification_status === "pending" && <Alert tone="info" title="Under review">An administrator is reviewing your documents. Once approved, you can book rides or register a bike/car under this account.</Alert>}
        {p.verification_status === "rejected" && <Alert tone="error" title="Verification rejected">{p.verification_notes ?? "Please upload clearer documents and submit again."}</Alert>}
        {(p.verification_status === "unsubmitted" || p.verification_status === "rejected") && (
          <VerifyForm userId={s.userId} category={p.user_category}
            uploaded={(docs ?? []).filter((d) => d.status === "pending").map((d) => d.doc_type as string)} />
        )}
        <p className="text-center text-sm"><Link href="/dashboard" className="text-slate-500 hover:text-slate-800">Skip for now</Link></p>
      </div>
    </div>
  );
}

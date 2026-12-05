import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { pkr } from "@/lib/format";
import { PageHeader, Alert } from "@/components/ui/misc";
import { VehicleForm } from "./vehicle-form";

export const metadata = { title: "Register vehicle" };

export default async function NewVehicle() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const { data: cats } = await supabase.from("vehicle_categories").select("code, name, max_passengers, default_mileage_kmpl").eq("is_active", true).order("code");
  const fees = await Promise.all((cats ?? []).map(async (c) => {
    const { data } = await supabase.rpc("current_vehicle_fee", { p_category: c.code });
    return { ...c, fee: Number((data as { fee_amount: number }[] | null)?.[0]?.fee_amount ?? 0) };
  }));
  return (
    <>
      <PageHeader title="Register a vehicle" description="Step 1 of 4 — vehicle details. Next: documents, registration fee, admin review." />
      {s.profile.verification_status !== "verified" && <Alert tone="warning" className="mb-4">Your identity must be verified before the vehicle can be approved. You can still start the registration.</Alert>}
      <div className="mb-4 flex flex-wrap gap-2 text-sm">{fees.map((f) => <span key={f.code} className="rounded-full bg-white px-3 py-1 ring-1 ring-slate-200">{f.name}: one-time fee <b>{pkr(f.fee)}</b></span>)}</div>
      <VehicleForm userId={s.userId} categories={fees} />
    </>
  );
}

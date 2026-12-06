import Link from "next/link";
import { CarFront, PauseCircle, ShieldAlert } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { DriverConsole } from "./driver-console";

export const metadata = { title: "Go online" };

function Notice({ icon: Icon, title, body, action }: { icon: typeof CarFront; title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-slate-100 p-6">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-xl">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-slate-100"><Icon className="size-7 text-slate-700" /></span>
        <h1 className="mt-4 text-xl font-bold">{title}</h1>
        <p className="mt-2 text-sm text-slate-600">{body}</p>
        {action && <div className="mt-5">{action}</div>}
      </div>
    </div>
  );
}

export default async function GoOnline() {
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [{ data: vehicles }, { data: avail }, { data: busy }, { data: settings }] = await Promise.all([
    supabase.from("vehicles").select("id, make, model, plate_number, category_code, passenger_capacity").eq("owner_id", s.userId).eq("status", "approved"),
    supabase.from("driver_availability").select("vehicle_id, is_online, updated_at").eq("provider_id", s.userId).maybeSingle(),
    supabase.from("rides").select("id").eq("provider_id", s.userId).eq("status", "in_progress").limit(1).maybeSingle(),
    supabase.from("admin_settings").select("key, value").in("key", ["instant.enabled", "commission.rate_percent"]),
  ]);
  const setting = (k: string) => settings?.find((r) => r.key === k)?.value;
  const rate = Number(setting("commission.rate_percent") ?? 10);

  if (setting("instant.enabled") === false)
    return <Notice icon={PauseCircle} title="Ride Now is paused" body="On-demand rides are currently turned off by the administrators. You can still offer scheduled rides." action={<Button asChild size="lg" className="w-full"><Link href="/rider/offer">Offer a scheduled ride</Link></Button>} />;
  if (s.profile.provider_status !== "active")
    return <Notice icon={ShieldAlert} title="Account not active" body={`Your rider account is ${s.profile.provider_status.replace("_", " ")}. Complete verification or clear pending commission to go online.`} action={<Button asChild size="lg" className="w-full"><Link href="/rider">Go to dashboard</Link></Button>} />;
  if ((vehicles ?? []).length === 0)
    return <Notice icon={CarFront} title="Add an approved vehicle" body="You need at least one vehicle approved by the URS team before you can accept requests." action={<Button asChild size="lg" className="w-full"><Link href="/rider/vehicles">My vehicles</Link></Button>} />;

  return <DriverConsole vehicles={vehicles ?? []} initialOnline={Boolean(avail?.is_online)} initialVehicle={avail?.vehicle_id ?? null} busyRideId={busy?.id ?? null} commissionRate={Number.isFinite(rate) ? rate : 10} />;
}

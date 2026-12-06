import Link from "next/link";
import { ShieldCheck, ZapOff } from "lucide-react";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { passengerPresets } from "@/lib/data/passenger";
import { decodePlace } from "@/lib/place-codec";
import { Button } from "@/components/ui/button";
import { RideNow } from "./ride-now";

export const metadata = { title: "Ride now" };

function Notice({ icon: Icon, title, text, action }: { icon: typeof ZapOff; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="grid h-full place-items-center p-6">
      <div className="max-w-sm text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-slate-100"><Icon className="size-7 text-slate-700" /></span>
        <h1 className="mt-4 text-xl font-bold">{title}</h1>
        <p className="mt-2 text-sm text-slate-600">{text}</p>
        {action && <div className="mt-5">{action}</div>}
      </div>
    </div>
  );
}

export default async function RequestRide({ searchParams }: { searchParams: Promise<{ to?: string }> }) {
  const sp = await searchParams;
  const s = await requireSession();
  const supabase = await supabaseServer();
  const [presets, { data: settings }, { data: live }] = await Promise.all([
    passengerPresets(s.userId),
    supabase.from("admin_settings").select("key, value").in("key", ["instant.enabled", "payments.methods", "payments.mode", "instant.request_timeout_minutes"]),
    supabase.from("instant_requests").select("id, status, pickup_name, dropoff_name, seats, quoted_contribution, expires_at, ride_id, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng")
      .eq("passenger_id", s.userId).eq("status", "searching").gt("expires_at", new Date().toISOString()).maybeSingle(),
  ]);
  const set = Object.fromEntries((settings ?? []).map((x) => [x.key, x.value]));
  if (set["instant.enabled"] === false) {
    return <Notice icon={ZapOff} title="Ride Now is paused" text="On-demand rides are turned off by the URS administrators right now. You can still book a scheduled ride."
      action={<Button asChild><Link href="/passenger/find">Find a scheduled ride</Link></Button>} />;
  }
  if (s.profile.verification_status !== "verified") {
    return <Notice icon={ShieldCheck} title="Verify your university identity"
      text={s.profile.verification_status === "pending" ? "Your documents are being reviewed. You can request rides as soon as you are verified." : "Only verified BUITEMS students and staff can request rides. It takes a couple of minutes to upload your documents."}
      action={s.profile.verification_status === "pending" ? undefined : <Button asChild><Link href="/onboarding/verify">Verify now</Link></Button>} />;
  }
  return (
    <RideNow presets={presets} initial={live ?? null} initialDest={decodePlace(sp.to)} timeoutMin={Number(set["instant.request_timeout_minutes"] ?? 5)}
      methods={((set["payments.methods"] as string[]) ?? ["cash"]).filter((m) => m === "cash" || m === "digital")} testMode={set["payments.mode"] !== "live"} />
  );
}

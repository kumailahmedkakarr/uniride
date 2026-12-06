import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { supabaseServer } from "@/lib/supabase/server";
import { DashboardShell } from "@/components/shell/dashboard-shell";

export default async function PassengerLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession();
  const p = s.profile;
  const supabase = await supabaseServer();
  const { count: vehicleCount } = await supabase
    .from("vehicles")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", s.userId);
  const hasRiderSetup = s.roles.some((r) => r.role === "provider") || (vehicleCount ?? 0) > 0;
  const banner = p.verification_status !== "verified" ? (
    <div className="bg-amber-50 px-4 py-2.5 text-sm text-amber-900 sm:px-6">
      {p.verification_status === "pending" ? "Your university identity is being verified. You can browse rides; booking opens once you are verified." :
        <>Verify your university identity to book rides. <Link className="font-semibold underline" href="/onboarding/verify">Verify now</Link></>}
    </div>
  ) : null;
  return (
    <DashboardShell area="passenger" userId={s.userId} userName={p.full_name} notificationsHref="/passenger/notifications" banner={banner}
      switchTo={[{ href: "/rider", label: hasRiderSetup ? "Switch to Rider" : "Become a Rider" }, ...(s.isAdmin ? [{ href: "/admin", label: "Admin control center" }] : [])]}>
      {children}
    </DashboardShell>
  );
}

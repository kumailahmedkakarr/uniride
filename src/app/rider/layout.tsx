import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { DashboardShell } from "@/components/shell/dashboard-shell";

export default async function RiderLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession();
  const p = s.profile;
  let banner: React.ReactNode = null;
  if (p.verification_status !== "verified") {
    banner = <Banner tone="amber">Verify your university identity before registering a vehicle. <Link className="font-semibold underline" href="/onboarding/verify">Verify now</Link></Banner>;
  } else if (p.provider_status === "suspended_dues") {
    banner = <Banner tone="red">Ride publishing is suspended because platform commission is overdue. <Link className="font-semibold underline" href="/rider/commission">Settle or dispute dues</Link></Banner>;
  } else if (p.provider_status === "suspended_admin") {
    banner = <Banner tone="red">Your ride-provider privileges are suspended: {p.suspension_reason}. <Link className="font-semibold underline" href="/rider/support">Contact support</Link></Banner>;
  } else if (p.licence_status !== "verified") {
    banner = <Banner tone="amber">{p.licence_status === "pending" ? "Your driving licence is under review." : <>Upload your driving licence to become a ride provider. <Link className="font-semibold underline" href="/rider/profile">Upload licence</Link></>}</Banner>;
  }
  return (
    <DashboardShell area="rider" userId={s.userId} userName={p.full_name} notificationsHref="/rider/notifications" banner={banner}
      switchTo={[{ href: "/passenger", label: "Switch to passenger" }, ...(s.isAdmin ? [{ href: "/admin", label: "Admin control center" }] : [])]}>
      {children}
    </DashboardShell>
  );
}

function Banner({ tone, children }: { tone: "amber" | "red"; children: React.ReactNode }) {
  return <div className={`px-4 py-2.5 text-sm sm:px-6 ${tone === "red" ? "bg-red-50 text-red-900" : "bg-amber-50 text-amber-900"}`}>{children}</div>;
}

import { requireAdmin } from "@/lib/auth/session";
import { DashboardShell } from "@/components/shell/dashboard-shell";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const s = await requireAdmin();
  return (
    <DashboardShell area="admin" userId={s.userId} userName={`${s.profile.full_name} (${s.isSuperAdmin ? "Super admin" : "Campus admin"})`}
      notificationsHref="/admin/notifications"
      switchTo={[{ href: "/passenger", label: "Passenger view" }, { href: "/rider", label: "Ride provider view" }]}>
      {children}
    </DashboardShell>
  );
}

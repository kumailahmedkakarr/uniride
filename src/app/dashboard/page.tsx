import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";

/** Post-login router: admins → /admin, providers → /rider, everyone else → /passenger. */
export default async function DashboardRouter() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!s.profile) redirect("/register/incomplete");
  if (s.profile.account_status !== "active") redirect("/suspended");
  if (s.isAdmin) redirect("/admin");
  if (s.roles.some((r) => r.role === "provider")) redirect("/rider");
  redirect("/passenger");
}

import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import type { AppRole, Profile } from "@/lib/types";

export interface Session {
  userId: string;
  email: string;
  profile: Profile | null;
  roles: { role: AppRole; campus_id: string | null }[];
  isSuperAdmin: boolean;
  isAdmin: boolean;
  adminCampusIds: string[];
}

/** Resolved once per request. Uses getUser() (verified with Supabase Auth), never the unverified cookie session. */
export const getSession = cache(async (): Promise<Session | null> => {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const [{ data: profile }, { data: roles }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("user_roles").select("role, campus_id").eq("user_id", user.id),
  ]);
  const list = (roles ?? []) as Session["roles"];
  const isSuperAdmin = list.some((r) => r.role === "super_admin");
  return {
    userId: user.id,
    email: user.email ?? "",
    profile: (profile as Profile) ?? null,
    roles: list,
    isSuperAdmin,
    isAdmin: isSuperAdmin || list.some((r) => r.role === "campus_admin"),
    adminCampusIds: list.filter((r) => r.role === "campus_admin" && r.campus_id).map((r) => r.campus_id!) ,
  };
});

export async function requireSession(): Promise<Session & { profile: Profile }> {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!s.profile) redirect("/register/incomplete");
  if (s.profile.account_status !== "active") redirect("/suspended");
  return s as Session & { profile: Profile };
}

export async function requireAdmin() {
  const s = await requireSession();
  if (!s.isAdmin) redirect("/dashboard");
  return s;
}

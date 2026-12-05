import { createContext, useContext, useEffect, useState, useCallback } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

export type Profile = {
  id: string; full_name: string; email: string; phone: string | null; user_category: string; campus_id: string | null;
  verification_status: string; licence_status: string; provider_status: string; account_status: string; rating_avg: number; rating_count: number;
};
type Ctx = { session: Session | null; profile: Profile | null; loading: boolean; reload: () => Promise<void> };
const AuthCtx = createContext<Ctx>({ session: null, profile: null, loading: true, reload: async () => {} });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) { setProfile(null); return; }
    const { data } = await supabase.from("profiles")
      .select("id, full_name, email, phone, user_category, campus_id, verification_status, licence_status, provider_status, account_status, rating_avg, rating_count")
      .eq("id", s.user.id).maybeSingle();
    setProfile((data as Profile) ?? null);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => { setSession(data.session); await loadProfile(data.session); setLoading(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { setSession(s); loadProfile(s); });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  return <AuthCtx.Provider value={{ session, profile, loading, reload: () => loadProfile(session) }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);

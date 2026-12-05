import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseServer } from "@/lib/supabase/server";

const OTP_TYPES: EmailOtpType[] = ["signup", "email", "recovery", "invite", "magiclink", "email_change"];

/**
 * Landing for every auth email link (confirm signup, reset password, change email).
 *
 * Two link styles are accepted:
 *  - `?token_hash=…&type=…` — works on ANY device or browser. Recommended: set the
 *    Supabase email templates to link here (see docs/DEPLOYMENT.md).
 *  - `?code=…` (Supabase default, PKCE) — only works in the browser that started
 *    the flow. Opened elsewhere, Supabase has still confirmed the email, so we
 *    send the user to sign in instead of showing a dead end.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const nextParam = url.searchParams.get("next") ?? "/dashboard";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/dashboard";
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const supabase = await supabaseServer();
  const go = (path: string) => NextResponse.redirect(new URL(path, url.origin));

  if (tokenHash && type && OTP_TYPES.includes(type)) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return go(type === "recovery" ? "/reset-password" : next);
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return go(next);
    if (next !== "/reset-password") return go("/login?confirmed=1");
  }

  const isReset = next === "/reset-password" || type === "recovery";
  const msg = isReset ? "This password reset link is invalid or has expired. Request a new one." : "This link is invalid or has expired. Sign in, or ask for a new confirmation email.";
  return go("/login?error=" + encodeURIComponent(msg));
}

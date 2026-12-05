/**
 * True when the public Supabase settings are present. NEXT_PUBLIC_* values are
 * inlined at build time, so after adding them in Vercel you must redeploy.
 */
export const supabaseConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

/** Names only — values are never shown. Keep in step with .env.example. */
export const REQUIRED_ENV = [
  ["NEXT_PUBLIC_SUPABASE_URL", "Supabase → Project Settings → Data API → Project URL"],
  ["NEXT_PUBLIC_SUPABASE_ANON_KEY", "Supabase → Project Settings → API Keys → Legacy → anon public"],
  ["SUPABASE_SERVICE_ROLE_KEY", "Supabase → Project Settings → API Keys → Legacy → service_role (server only)"],
  ["NEXT_PUBLIC_APP_URL", "Your deployed URL, e.g. https://uniride.vercel.app"],
  ["IDENTITY_HMAC_KEY", "openssl rand -hex 32"],
  ["IDENTITY_ENCRYPTION_KEY", "openssl rand -base64 32"],
  ["CRON_SECRET", "openssl rand -hex 16"],
  ["PAYMENT_SANDBOX_SECRET", "openssl rand -hex 16"],
] as const;

import "server-only";
import { z } from "zod";

/** Server-side environment. Validated lazily so `next build` works without secrets. */
const serverSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  IDENTITY_HMAC_KEY: z.string().min(32, "IDENTITY_HMAC_KEY must be at least 32 characters"),
  IDENTITY_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "IDENTITY_ENCRYPTION_KEY must be 32 bytes, base64-encoded"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  PAYMENT_SANDBOX_SECRET: z.string().min(16).optional(),
  CRON_SECRET: z.string().min(16).optional(),
});

let cached: z.infer<typeof serverSchema> | null = null;
export function serverEnv() {
  if (!cached) {
    const parsed = serverSchema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      throw new Error(`Invalid server environment — see .env.example. ${issues}`);
    }
    cached = parsed.data;
  }
  return cached;
}

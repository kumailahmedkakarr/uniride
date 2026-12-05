import { randomBytes } from "node:crypto";
process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://localhost:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "unit-test-anon-key-not-a-real-key";
process.env.SUPABASE_SERVICE_ROLE_KEY = "unit-test-service-key-not-a-real-key";
process.env.IDENTITY_HMAC_KEY = "unit-test-hmac-key-0123456789abcdef0123";
process.env.IDENTITY_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.PAYMENT_SANDBOX_SECRET = "unit-test-sandbox-secret";

import "server-only";
import { createSign } from "node:crypto";

/**
 * Firebase Cloud Messaging (HTTP v1). Requires FCM_SERVICE_ACCOUNT_JSON
 * (service-account JSON) and device tokens registered by the mobile app.
 * In-app notifications (Supabase Realtime) work without it.
 */
interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

function account(): ServiceAccount | null {
  try {
    return process.env.FCM_SERVICE_ACCOUNT_JSON ? (JSON.parse(process.env.FCM_SERVICE_ACCOUNT_JSON) as ServiceAccount) : null;
  } catch {
    return null;
  }
}

export const pushConfigured = () => account() !== null;

async function accessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(sa.private_key).toString("base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
  });
  if (!res.ok) throw new Error(`FCM auth failed: ${res.status}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

export async function sendPush(deviceToken: string, title: string, body: string, data: Record<string, string> = {}) {
  const sa = account();
  if (!sa) return false;
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: "POST",
    headers: { authorization: `Bearer ${await accessToken(sa)}`, "content-type": "application/json" },
    body: JSON.stringify({ message: { token: deviceToken, notification: { title, body }, data } }),
  });
  return res.ok;
}

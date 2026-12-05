import "server-only";

/**
 * SMS provider interface used for SOS alerts to emergency contacts.
 * Configure SMS_API_URL + SMS_API_KEY (+ SMS_SENDER) for a Pakistani bulk-SMS
 * gateway that accepts JSON {to, from, text} with a Bearer key; adapt
 * `send` for other providers. Returns false when not configured so callers
 * can tell the user honestly that contacts were not texted.
 */
export function smsConfigured(): boolean {
  return Boolean(process.env.SMS_API_URL && process.env.SMS_API_KEY);
}

export async function sendSms(to: string, text: string): Promise<boolean> {
  if (!smsConfigured()) return false;
  const res = await fetch(process.env.SMS_API_URL!, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.SMS_API_KEY}` },
    body: JSON.stringify({ to, from: process.env.SMS_SENDER ?? "URS", text: text.slice(0, 300) }),
  });
  return res.ok;
}

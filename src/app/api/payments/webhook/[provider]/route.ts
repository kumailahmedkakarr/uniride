import { NextResponse, type NextRequest } from "next/server";
import { handleWebhook } from "@/lib/payments/webhook";

/** Gateway → URS server-to-server notification. Signature verified before any DB call. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const body = await req.text();
  if (body.length > 64_000) return NextResponse.json({ error: "payload too large" }, { status: 413 });
  const { status, result } = await handleWebhook(provider, body, req.headers);
  return NextResponse.json({ result }, { status });
}

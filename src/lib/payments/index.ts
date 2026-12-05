import "server-only";
import { easypaisaProvider } from "./easypaisa";
import { jazzcashProvider } from "./jazzcash";
import { sandboxProvider } from "./sandbox";
import type { PaymentProvider, ProviderId } from "./types";

const providers: Record<ProviderId, PaymentProvider> = {
  sandbox: sandboxProvider,
  easypaisa: easypaisaProvider,
  jazzcash: jazzcashProvider,
};

export function getProvider(id: string): PaymentProvider | null {
  return (providers as Record<string, PaymentProvider>)[id] ?? null;
}

/** Providers usable in the current payments.mode ('sandbox' → only sandbox; 'live' → configured gateways). */
export function availableProviders(mode: "sandbox" | "live"): { id: ProviderId; label: string }[] {
  return Object.values(providers)
    .filter((p) => (mode === "sandbox" ? p.id === "sandbox" : p.id !== "sandbox") && p.isConfigured())
    .map((p) => ({ id: p.id, label: p.label }));
}

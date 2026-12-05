import "server-only";
import { PaymentConfigError, type PaymentProvider } from "./types";

/**
 * Easypaisa adapter placeholder implementing the shared interface.
 * Easypaisa's hosted checkout / callback signing scheme is issued per
 * merchant agreement; implement createCheckout + verifyWebhook from that
 * document. Required env (planned): EASYPAISA_STORE_ID, EASYPAISA_HASH_KEY,
 * EASYPAISA_CHECKOUT_URL. Until then the provider reports itself as not
 * configured and the UI does not offer it.
 */
export const easypaisaProvider: PaymentProvider = {
  id: "easypaisa",
  label: "Easypaisa",
  isConfigured: () => false,
  async createCheckout() {
    throw new PaymentConfigError("Easypaisa integration is not activated");
  },
  async verifyWebhook() {
    throw new PaymentConfigError("Easypaisa integration is not activated");
  },
};

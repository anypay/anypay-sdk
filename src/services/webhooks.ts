import type { Anypay, RequestOptions } from "../client.js";
import { seg } from "../internal.js";
import type { PageParams, Webhook, WebhookAttempt } from "../types.js";

/**
 * Webhook delivery records of the account (JWT). Get it from `client.webhooks`.
 *
 * Anypay webhooks are not signed. Before acting on one, re-read the invoice with `client.invoices.get` and
 * trust that status. To turn a received legacy webhook body into a CloudEvent, see `normalizeLegacyWebhook`
 * in `@anypay/client/events`.
 */
export class WebhooksService {
  constructor(private readonly client: Anypay) {}

  /** Lists webhook deliveries (`GET /v1/api/webhooks`, operation listWebhooks). */
  async list(params: PageParams = {}, opts?: RequestOptions): Promise<Webhook[]> {
    const out = await this.client.call<{ webhooks: Webhook[] }>({
      method: "GET",
      path: "/v1/api/webhooks",
      auth: "bearerJwt",
      query: { limit: params.limit, offset: params.offset },
      signal: opts?.signal,
    });
    return out.webhooks;
  }

  /** Sends an invoice's webhook again now (`POST /v1/api/webhooks/{uid}/attempts`, operation attemptWebhook). */
  async attempt(invoiceUid: string, opts?: RequestOptions): Promise<WebhookAttempt> {
    return this.client.call<WebhookAttempt>({
      method: "POST",
      path: `/v1/api/webhooks/${seg(invoiceUid)}/attempts`,
      auth: "bearerJwt",
      signal: opts?.signal,
    });
  }
}

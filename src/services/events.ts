import type { Anypay, RequestOptions } from "../client.js";
import { seg } from "../internal.js";
import type { StoredEvent } from "../types.js";

/**
 * Stored server events (JWT). Get it from `client.events`. These are the server's own event rows, whose
 * `type` is a legacy topic; the CloudEvents contract is in `@anypay/client/events`.
 */
export class EventsService {
  constructor(private readonly client: Anypay) {}

  /** Events of the account (`GET /v1/api/account/events`, operation listAccountEvents). */
  async listForAccount(opts?: RequestOptions): Promise<StoredEvent[]> {
    const out = await this.client.call<{ events: StoredEvent[] }>({
      method: "GET",
      path: "/v1/api/account/events",
      auth: "bearerJwt",
      signal: opts?.signal,
    });
    return out.events;
  }

  /** Events of an invoice (`GET /v1/api/invoices/{uid}/events`, operation listInvoiceEvents). */
  async listForInvoice(invoiceUid: string, order?: "asc" | "desc", opts?: RequestOptions): Promise<StoredEvent[]> {
    const out = await this.client.call<{ events: StoredEvent[] }>({
      method: "GET",
      path: `/v1/api/invoices/${seg(invoiceUid)}/events`,
      auth: "bearerJwt",
      query: { order },
      signal: opts?.signal,
    });
    return out.events;
  }
}

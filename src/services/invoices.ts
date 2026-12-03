import type { Anypay, RequestOptions } from "../client.js";
import { APIError } from "../errors.js";
import { isoTime, seg } from "../internal.js";
import { Decimal } from "../money.js";
import type {
  CancelledInvoice,
  ConfirmResult,
  CreatedInvoice,
  CreateInvoiceParams,
  InvoiceSummary,
  InvoiceWithPayment,
  ListInvoicesParams,
  WalletPaymentOptions,
} from "../types.js";

/** The invoice routes. Get it from `client.invoices`. */
export class InvoicesService {
  constructor(private readonly client: Anypay) {}

  /**
   * Creates an invoice with the account access token (`POST /api/v1/invoices`, operation createInvoice).
   * The amount is sent as a decimal string.
   */
  async create(params: CreateInvoiceParams, opts?: RequestOptions): Promise<CreatedInvoice> {
    return this.#create("/api/v1/invoices", params, opts);
  }

  /**
   * Creates an invoice on the deprecated v0 route `POST /invoices` (operation createInvoiceDeprecated), which
   * older clients use. Its payment options carry only uri, chain, currency and amount. Prefer create.
   */
  async createLegacy(params: CreateInvoiceParams, opts?: RequestOptions): Promise<CreatedInvoice> {
    return this.#create("/invoices", params, opts);
  }

  async #create(path: string, params: CreateInvoiceParams, opts?: RequestOptions): Promise<CreatedInvoice> {
    const body = { ...params, amount: Decimal.from(params.amount) };
    const out = await this.client.call<{ invoice: CreatedInvoice; uid?: string }>({
      method: "POST",
      path,
      auth: "accessToken",
      body,
      signal: opts?.signal,
    });
    if (!out.invoice.uid && out.uid) out.invoice.uid = out.uid;
    return out.invoice;
  }

  /**
   * Reads an invoice by uid (`GET /api/v1/invoices/{uid}`, operation getInvoice). It needs no credentials.
   * The answer nests the invoice under `invoice`, with the payment next to it once paid.
   *
   * The server answers an unknown uid with a 500; that is thrown as an APIError with code `not_found`.
   *
   * Webhooks are not signed: before acting on one, re-read the invoice with get and trust its status.
   */
  async get(uid: string, opts?: RequestOptions): Promise<InvoiceWithPayment> {
    try {
      return await this.client.call<InvoiceWithPayment>({
        method: "GET",
        path: `/api/v1/invoices/${seg(uid)}`,
        signal: opts?.signal,
      });
    } catch (err) {
      if (err instanceof APIError && err.status === 500) err.code = "not_found";
      throw err;
    }
  }

  /**
   * Lists invoices (`GET /invoices`, operation listInvoices, access token). The spec flags that account
   * scoping of this route is not confirmed in the server; do not rely on it returning only your invoices.
   */
  async list(params: ListInvoicesParams = {}, opts?: RequestOptions): Promise<InvoiceSummary[]> {
    const out = await this.client.call<{ invoices: InvoiceSummary[] }>({
      method: "GET",
      path: "/invoices",
      auth: "accessToken",
      query: {
        limit: params.limit,
        offset: params.offset,
        start_date_created: params.createdFrom === undefined ? undefined : isoTime(params.createdFrom),
        end_date_created: params.createdBefore === undefined ? undefined : isoTime(params.createdBefore),
      },
      signal: opts?.signal,
    });
    return out.invoices;
  }

  /**
   * Cancels an unpaid invoice of the account (`DELETE /invoices/{uid}`, operation cancelInvoice, access
   * token). An unknown uid throws an APIError with code `not_found`. The server answers a second cancel with
   * a 500; cancel then re-reads the invoice and, if it is cancelled, the error's code is `already_cancelled`.
   */
  async cancel(uid: string, opts?: RequestOptions): Promise<CancelledInvoice> {
    try {
      return await this.client.call<CancelledInvoice>({
        method: "DELETE",
        path: `/invoices/${seg(uid)}`,
        auth: "accessToken",
        signal: opts?.signal,
      });
    } catch (err) {
      if (err instanceof APIError && err.status === 500) {
        try {
          const got = await this.get(uid, opts);
          if (got.invoice.status === "cancelled") err.code = "already_cancelled";
        } catch {
          // Keep the original error.
        }
      }
      throw err;
    }
  }

  /**
   * Adds a note to an invoice (`POST /invoices/{uid}/notes`, operation createInvoiceNote, access token). The
   * answer's shape is not settled in the spec and is returned as parsed.
   */
  async addNote(uid: string, note: string, opts?: RequestOptions): Promise<unknown> {
    return this.client.call({
      method: "POST",
      path: `/invoices/${seg(uid)}/notes`,
      auth: "accessToken",
      body: { note },
      signal: opts?.signal,
    });
  }

  /**
   * Asks the server to check the invoice's payment confirmation now (`GET /api/v1/invoices/{uid}/confirm`,
   * operation confirmInvoice, public). A failed check is a 500 APIError, message "Failed to confirm invoice".
   */
  async confirm(uid: string, opts?: RequestOptions): Promise<ConfirmResult> {
    return this.client.call<ConfirmResult>({
      method: "GET",
      path: `/api/v1/invoices/${seg(uid)}/confirm`,
      signal: opts?.signal,
    });
  }

  /**
   * The payment of an invoice (`GET /v1/api/invoices/{uid}/payment`, operation getInvoicePayment, JWT). The
   * shape is not settled in the spec.
   */
  async payment(uid: string, opts?: RequestOptions): Promise<unknown> {
    return this.client.call({
      method: "GET",
      path: `/v1/api/invoices/${seg(uid)}/payment`,
      auth: "bearerJwt",
      signal: opts?.signal,
    });
  }

  /**
   * The invoice's payment options (`GET /invoices/{uid}/payment_options`, operation getInvoicePaymentOptions,
   * public). The shape is not settled in the spec.
   */
  async paymentOptions(uid: string, opts?: RequestOptions): Promise<unknown> {
    return this.client.call({
      method: "GET",
      path: `/invoices/${seg(uid)}/payment_options`,
      signal: opts?.signal,
    });
  }

  /**
   * The payment options a wallet sees (`GET /i/{uid}`, operation listPaymentOptions, JSON Payment Protocol
   * v2, public). Paid and cancelled invoices are a 400.
   */
  async walletOptions(uid: string, opts?: RequestOptions): Promise<WalletPaymentOptions> {
    return this.client.call<WalletPaymentOptions>({
      method: "GET",
      path: `/i/${seg(uid)}`,
      headers: { Accept: "application/payment-options", "X-Paypro-Version": "2" },
      signal: opts?.signal,
    });
  }
}

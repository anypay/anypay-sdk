// Public request and response types. They are built on the types generated from the OpenAPI document
// (src/generated/openapi.ts), with the wire field names the API uses. Responses are returned exactly as the
// server sent them, so objects can carry more fields than these types list.
import type { components } from "./generated/openapi.js";
import type { AmountInput } from "./money.js";

type Schemas = components["schemas"];

/** Invoice status. The server's set grows (unpaid, paid, confirming, cancelled, expired, ...). */
export type InvoiceStatus = Schemas["InvoiceStatus"];

/** One way to pay an invoice (OpenAPI PaymentOption). Output amounts are in the coin's smallest unit. */
export type PaymentOption = Schemas["PaymentOption"];

/** An invoice as `GET /api/v1/invoices/{uid}` returns it (the object under `invoice`). */
export type Invoice = Schemas["InvoiceResponse"]["invoice"] & {
  /** The merchant's reference given at creation. The public read route does not return it today. */
  external_id?: string | null;
};

/** An invoice as the create routes return it. */
export type CreatedInvoice = Schemas["CreatedInvoice"] & {
  external_id?: string | null;
  redirect_url?: string;
};

/** The answer of `invoices.get`: the invoice and, once paid, its payment (shape not settled in the spec). */
export interface InvoiceWithPayment {
  invoice: Invoice;
  payment?: Record<string, unknown> | null;
}

/** Body of createInvoice (OpenAPI CreateInvoiceRequest). Only `amount` is required. */
export type CreateInvoiceParams = Omit<Schemas["CreateInvoiceRequest"], "amount"> & {
  /** Amount in `currency`, sent as a decimal string. A number is converted exactly with Decimal.fromNumber. */
  amount: AmountInput;
};

/** A listed invoice row (OpenAPI InvoiceSummary). */
export type InvoiceSummary = Schemas["InvoiceSummary"];

/** Filters for `invoices.list`. */
export interface ListInvoicesParams {
  /** Page size; the server default is 100. */
  limit?: number;
  offset?: number;
  /** Invoices created at or after this time. */
  createdFrom?: Date | string;
  /** Invoices created before this time. The server ignores createdFrom when both are set (see the spec). */
  createdBefore?: Date | string;
}

/** The answer of `invoices.cancel`. */
export interface CancelledInvoice {
  uid: string;
  account_id: number;
  status: string;
  [key: string]: unknown;
}

/** The answer of `invoices.confirm`. */
export interface ConfirmResult {
  success: boolean;
  payment?: unknown;
  confirmation?: unknown;
}

/** JSON Payment Protocol v2 payment options of `GET /i/{uid}` (OpenAPI PaymentOptions). */
export type WalletPaymentOptions = Schemas["PaymentOptions"];

/** One output of a payment request template: pay `amount` (in `currency`) to `address`. */
export interface PaymentTemplateOutput {
  address: string;
  /** Sent as a decimal string. */
  amount: AmountInput;
  /** Denomination of amount, for example USD. Omitted means the template currency. */
  currency?: string;
}

/** One coin the payer may choose, with its outputs. */
export interface PaymentTemplate {
  currency: string;
  chain?: string;
  to: PaymentTemplateOutput[];
}

/** Optional settings of a payment request. */
export interface PaymentRequestOptions {
  /** URL the invoice webhooks are POSTed to. Stored on the invoice. */
  webhook_url?: string;
  /** Where the payer is sent after paying. Stored on the invoice. */
  redirect_url?: string;
  /** Invoice memo shown to the payer. Stored on the invoice. */
  memo?: string;
  /**
   * @deprecated The server accepts `options.webhook` but never stores it. The client sends this value as
   * `webhook_url` instead.
   */
  webhook?: string;
  /** @deprecated Sent as `redirect_url`, for the same reason as webhook. */
  redirect?: string;
  /** Stored on the invoice. Nothing signs with it today. */
  secret?: string;
  metadata?: Record<string, unknown>;
  fee_rate_level?: string;
  fee_rate?: number;
  fee?: number;
  /** Other keys are sent as given. */
  [key: string]: unknown;
}

/** Body of `POST /r`. */
export interface CreatePaymentRequestParams {
  /** One entry per coin. Always sent as an array; a single object is wrapped. */
  template: PaymentTemplate[] | PaymentTemplate;
  options?: PaymentRequestOptions;
}

/** The stored payment request `POST /r` returns (OpenAPI PaymentRequestRecord). */
export type PaymentRequest = Schemas["PaymentRequestRecord"];

/** A price (OpenAPI Price). */
export type Price = Schemas["Price"];

/** One point of a price history. */
export interface PricePoint {
  createdAt: string;
  avg: number;
}

/** A coin the server supports (OpenAPI Coin). */
export type Coin = Schemas["Coin"];

/** The answer of `POST /access_tokens`. */
export interface AccessToken {
  uid: string;
  account_id: number;
  email: string;
  [key: string]: unknown;
}

/** An account (OpenAPI Account). The server sends more fields than these. */
export type Account = Schemas["Account"] & Record<string, unknown>;

/** The answer of `account.login()`. */
export interface LoginResult {
  user: Account;
  /** The JWT. Pass it as the `jwt` option. */
  accessToken: string;
  [key: string]: unknown;
}

/** Paging for list routes. */
export interface PageParams {
  limit?: number;
  offset?: number;
}

/** A receiving address of the account (OpenAPI AccountAddress). */
export type AccountAddress = Schemas["AccountAddress"];

/** Body of `addresses.set`. */
export interface SetAddressParams {
  chain: string;
  currency: string;
  /** The address. */
  value: string;
  label?: string;
}

/** The answer of `addresses.set`. */
export interface SetAddressResult {
  currency: string;
  value: string;
  label?: string;
  [key: string]: unknown;
}

/** A webhook delivery record (OpenAPI Webhook). */
export type Webhook = Schemas["Webhook"];

/** The answer of `webhooks.attempt`. */
export interface WebhookAttempt {
  attempt: unknown;
  webhook: Webhook;
}

/** A stored server event (OpenAPI StoredEvent). `type` is the server's legacy topic, not a CloudEvents type. */
export type StoredEvent = Schemas["StoredEvent"];

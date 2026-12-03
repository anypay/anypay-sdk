import type { Anypay, RequestOptions } from "../client.js";
import { seg } from "../internal.js";
import { Decimal } from "../money.js";
import type { CreatePaymentRequestParams, PaymentRequest, PaymentRequestOptions } from "../types.js";

/** The app-scoped payment request routes. Get it from `client.paymentRequests`. Every call needs an app token. */
export class PaymentRequestsService {
  constructor(private readonly client: Anypay) {}

  /**
   * Creates a payment request and its invoice (`POST /r`, operation createPaymentRequest, app token). The
   * template is always sent as an array and amounts as decimal strings; the `webhook_url` and `redirect_url`
   * aliases are sent as `options.webhook` and `options.redirect`.
   */
  async create(params: CreatePaymentRequestParams, opts?: RequestOptions): Promise<PaymentRequest> {
    const templates = Array.isArray(params.template) ? params.template : [params.template];
    const body: Record<string, unknown> = {
      template: templates.map((t) => ({
        ...t,
        to: t.to.map((o) => ({ ...o, amount: Decimal.from(o.amount) })),
      })),
    };
    if (params.options) body.options = requestOptions(params.options);
    return this.client.call<PaymentRequest>({
      method: "POST",
      path: "/r",
      auth: "appToken",
      body,
      signal: opts?.signal,
    });
  }

  /**
   * Cancels the invoice of a payment request made by the same app (`DELETE /r/{uid}`, operation
   * cancelPaymentRequest, app token). The spec notes that another app's invoice gives a 400, not a 403.
   */
  async cancel(uid: string, opts?: RequestOptions): Promise<void> {
    await this.client.request({ method: "DELETE", path: `/r/${seg(uid)}`, auth: "appToken", signal: opts?.signal });
  }
}

function requestOptions(o: PaymentRequestOptions): Record<string, unknown> {
  const { webhook_url, redirect_url, ...rest } = o;
  const merged: Record<string, unknown> = {
    ...rest,
    webhook: rest.webhook ?? webhook_url,
    redirect: rest.redirect ?? redirect_url,
  };
  return Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== undefined));
}

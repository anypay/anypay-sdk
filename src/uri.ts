/**
 * Returns the canonical payment URI of an invoice, `pay:?r=<base>/r/<uid>` (spec decision D3), for any
 * chain. `base` is the API base URL; a trailing slash is ignored. The server's own `invoice.uri` may use a
 * coin scheme (bitcoin:, dogecoin:, ...).
 */
export function paymentURI(base: string, uid: string): string {
  return `pay:?r=${base.replace(/\/+$/, "")}/r/${uid}`;
}

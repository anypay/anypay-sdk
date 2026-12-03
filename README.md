<p align="center">
  <img src="docs/assets/banner.svg" alt="Anypay TypeScript client" width="100%" />
</p>

# anypay-ts

The TypeScript client for the [Anypay](https://www.anypayx.com) REST API and its CloudEvents, built from
[anypay-spec](https://github.com/anypay/anypay-spec): the OpenAPI 3.1 document, the event JSON Schemas and the
language-neutral test vectors. [`SPEC.lock`](SPEC.lock) names the spec snapshot this code is built and tested against.
It is the TypeScript sibling of [anypay-go](https://github.com/anypay/anypay-go) and
[anypay-php](https://github.com/anypay/anypay-php), with the same operations and behaviour.

> **Status: pre-release (0.9.0-dev).** The API may change before 1.0. The spec's event schemas are still `draft`
> until they are marked stable. `com.anypayx.payment.failed.v1` is deprecated (decision D-5): use
> `com.anypayx.payment.reverted.v1`. This repository was
> `anypay/anypay-sdk`; version 0.8.x of `@anypay/client` was a hand-written client that this one replaces (see
> [Upgrading from 0.8](#upgrading-from-08)).

```sh
npm install @anypay/client
```

Works in Node 18 or newer, browsers, Deno, Bun and edge runtimes: it uses the global `fetch`. ESM and CommonJS.

## Use it

```ts
import { Anypay, isAPIError } from "@anypay/client";

const anypay = new Anypay({ accessToken: process.env.ANYPAY_ACCESS_TOKEN });

const invoice = await anypay.invoices.create({ amount: "10.50", currency: "USD", external_id: "order-1042" });
console.log(invoice.uid, anypay.paymentURI(invoice.uid));

// Public: anyone with the uid can read an invoice. The invoice is nested under `invoice`.
try {
  const { invoice: got } = await anypay.invoices.get(invoice.uid);
  console.log(got.status);
} catch (err) {
  if (isAPIError(err, "not_found")) console.log("no such invoice");
  else throw err;
}
```

Responses are returned exactly as the server sent them, with the API's field names (`payment_options`,
`external_id`, ...). The types come from the OpenAPI document; the server may send more fields than they list.

### Payment requests

A payment request offers the payer several coins, each with its own outputs. It needs an app token.

```ts
const anypay = new Anypay({ appToken: process.env.ANYPAY_APP_TOKEN });

const request = await anypay.paymentRequests.create({
  template: [
    { currency: "BSV", to: [{ address: "1BoatSLRHtKNngkdXEeobR76b53LETtpyT", amount: "1.50", currency: "USD" }] },
    { currency: "USDC", chain: "MATIC", to: [{ address: "0x...", amount: "1.50", currency: "USD" }] },
  ],
  options: {
    webhook_url: "https://merchant.example/anypay",
    redirect_url: "https://merchant.example/thanks",
    memo: "Order 1042",
  },
});
console.log(request.invoice_uid, request.uri, request.webpage_url);
```

The template is always sent as an array. `webhook_url`, `redirect_url` and `memo` are stored on the invoice. The
deprecated `webhook` and `redirect` keys, which the server accepts but never stores, are sent as `webhook_url` and
`redirect_url`.

### Credentials

Each operation uses the auth scheme the spec names for it. If the client does not have that credential, the call
throws `NoCredentialsError` and nothing is sent.

| Option              | Scheme                         | Used by                                           |
| ------------------- | ------------------------------ | ------------------------------------------------- |
| `accessToken`       | `Basic base64("<uid>:")`       | invoices (create, list, cancel, notes)            |
| `appToken`          | `Basic base64("<uid>:")`       | payment requests (`POST /r`)                      |
| `email`, `password` | `Basic base64("<email>:<pw>")` | `account.createAccessToken()` only                |
| `jwt`               | `Bearer <jwt>`                 | account, addresses, webhooks, stored events       |
| (none)              |                                | invoice reads, confirm, prices, coins, login, ... |

`anypay.with(options)` returns a copy with other options, so one client can serve several credentials:

```ts
const { accessToken } = await anypay.account.login(email, password);
const me = await anypay.with({ jwt: accessToken }).account.me();
```

Other options: `baseURL`, `fetch`, `userAgent`, `timeoutMs` (default 30 s) and `onRequest`. Every method takes a last
`{ signal }` argument to abort it.

### Money

Request amounts are sent as decimal strings (`"10.50"`, spec `RequestAmount`), never as floats. You can pass a
string, a number or a `Decimal`; a number is converted to the shortest exact decimal (`1e-8` becomes
`"0.00000001"`), and an invalid string such as `"1e5"` throws `InvalidDecimalError` before anything is sent.
Responses send amounts as JSON numbers; `Decimal.fromNumber(n)` gives their canonical string.

### Errors

A non-2xx answer throws an `APIError` with `status`, `serverMessage` (the Boom `message` or the `{"error": ...}`
body), `errorName`, the raw `body` and its parsed `json`, and a `code`: `unauthorized`, `not_found`, `bad_request`,
`already_cancelled`, `server_error` or `api_error`. `isAPIError(err, "not_found")` checks both at once. Network
failures and timeouts throw `ConnectionError`. Two server quirks from the spec are handled:

- `invoices.get` on an unknown uid gets a 500 from the server; its code is `not_found`.
- `invoices.cancel` on a cancelled invoice gets a 500; the client re-reads the invoice and the code is
  `already_cancelled`.

### Raw requests

`anypay.request({ method, path, auth, body, query, headers })` sends any request with the base URL, User-Agent,
credentials, timeout and error handling, and returns `{ status, headers, body, json() }`. A string body is sent
exactly as given.

### Webhooks

Anypay webhooks are not signed. Before acting on one, re-read the invoice with `invoices.get` and trust that status.

## Events

`@anypay/client/events` holds the CloudEvents contract: the envelope, the registry of event types
(`com.anypayx.<resource>.<action>.v<N>`), a generated type for each type's data, and validation against the spec's
JSON Schemas, which are bundled.

```ts
import { parseEvent, isEventOfType, createEvent } from "@anypay/client/events";

const ev = parseEvent(body); // checks the envelope, the type, dataschema and the data; throws EventError
if (isEventOfType(ev, "com.anypayx.invoice.paid.v1")) {
  console.log(ev.data.invoice.uid, ev.data.payment.txid);
}

const out = createEvent({
  type: "com.anypayx.invoice.cancelled.v1",
  id: crypto.randomUUID(),
  data: { invoice: { uid: "F28WujS5X", status: "cancelled" } },
});
```

### Legacy webhooks

The server's webhooks today are a flat invoice row or a `{topic, payload}` message. `normalizeLegacyWebhook(body)`
turns one into a canonical event type and data (spec PR #20), dropping secrets and personal data:

```ts
import { normalizeLegacyWebhook } from "@anypay/client/events";

const result = normalizeLegacyWebhook(JSON.parse(rawBody));
switch (result.kind) {
  case "event": // result.type, result.subject, result.data
  case "canonical": // already a CloudEvent: result.event
  case "raw": // a shape it knows but does not map: result.reason
  case "error": // result.code: bad-decimal, conflicting-fields, ...
}
```

Validation uses [Ajv](https://ajv.js.org), which compiles schemas with `new Function`. Runtimes that forbid that
(strict CSP) can still use the main client, which does not load the events module.

## What is covered

30 of the 35 operations in the OpenAPI document, the same set as anypay-go. The other five are listed in
[`test/openapi.test.ts`](test/openapi.test.ts) with the reason: the JWT copy of invoice creation, a v1 read route the
spec says not to use, and three wallet payment protocol steps. That test fails when the spec gains an operation that
is neither wrapped nor skipped.

| Service           | Methods                                                                                                               |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- |
| `invoices`        | `create`, `createLegacy`, `get`, `list`, `cancel`, `addNote`, `confirm`, `payment`, `paymentOptions`, `walletOptions` |
| `paymentRequests` | `create`, `cancel`                                                                                                    |
| `prices`          | `list`, `history`, `convert`, `baseCurrencies`, `coins`                                                               |
| `account`         | `createAccessToken`, `login`, `register`, `requestPasswordReset`, `me`, `payments`                                    |
| `addresses`       | `list`, `set`, `remove`                                                                                               |
| `webhooks`        | `list`, `attempt`                                                                                                     |
| `events`          | `listForAccount`, `listForInvoice`                                                                                    |

## Upgrading from 0.8

0.8 was written by hand before the spec existed. This version is a rewrite, so most code needs changes:

- `anypay.request(template, options)` and `app({ apiKey }).createInvoice(...)` become
  `new Anypay({ appToken }).paymentRequests.create({ template, options })`.
- `app.getInvoice({ uid })` becomes `invoices.get(uid)`, which returns `{ invoice, payment }`.
- The WebSocket client, `awaitPayment` polling, the `anypay` CLI and Joi validation are gone: the spec does not
  describe them yet. Poll `invoices.get` or handle webhooks instead.
- Amounts are sent as decimal strings, and errors are `APIError` instances.

## Development

```sh
npm ci
npm run check   # regenerate from spec/ and fail on a diff, typecheck, lint, tests, build
```

The tests run every vector in `spec/vectors` (http, auth, money, uri, events, normalizer). The files in `spec/` are
copied from anypay-spec and never edited here, and `src/generated/` and `src/events/generated/` are generated from
them:

```sh
scripts/sync-spec.sh ../anypay-spec "main@<commit>"   # copies spec files and runs npm run generate
```

## License

MIT

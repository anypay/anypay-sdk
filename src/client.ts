import { type AuthScheme, type Credentials, authorizationHeader, credentialsFor } from "./auth.js";
import { APIError, ConnectionError, NoCredentialsError } from "./errors.js";
import { paymentURI } from "./uri.js";
import { InvoicesService } from "./services/invoices.js";
import { PaymentRequestsService } from "./services/payment-requests.js";
import { PricesService } from "./services/prices.js";
import { AccountService } from "./services/account.js";
import { AddressesService } from "./services/addresses.js";
import { WebhooksService } from "./services/webhooks.js";
import { EventsService } from "./services/events.js";

/** This library's version, sent in the default User-Agent. */
export const VERSION = "0.9.0-dev.0";

/** The production API. */
export const DEFAULT_BASE_URL = "https://api.anypayx.com";

/** Options of {@link Anypay}. Credentials are listed in {@link Credentials}. */
export interface ClientOptions extends Credentials {
  /** API base URL, for example a staging server. A trailing slash is removed. Default {@link DEFAULT_BASE_URL}. */
  baseURL?: string;
  /** The fetch function to use. Default: the global fetch (Node 18+, browsers, Deno, Bun, workers). */
  fetch?: typeof fetch;
  /**
   * User-Agent header. Default `anypay-ts/<version>`. Browsers do not let scripts set it and drop it; pass
   * an empty string to send none.
   */
  userAgent?: string;
  /** Per-request timeout in milliseconds. Default 30000. 0 turns it off. */
  timeoutMs?: number;
  /**
   * Called with every outgoing request just before it is sent, after auth headers are set. Use it for
   * logging or extra headers. Do not log the Authorization header: it carries secrets.
   */
  onRequest?: (request: OutgoingRequest) => void;
}

/** What {@link ClientOptions.onRequest} receives. `headers` may be changed. */
export interface OutgoingRequest {
  method: string;
  url: string;
  headers: Headers;
  body: string | undefined;
}

/** Per-call options. */
export interface RequestOptions {
  /** Aborts the request. Combined with the client timeout. */
  signal?: AbortSignal;
}

/** One raw API call for {@link Anypay.request}. */
export interface RawRequest extends RequestOptions {
  method: string;
  /** API path, for example "/invoices". It may carry a query string. */
  path: string;
  /** The auth scheme to use. Default "none". */
  auth?: AuthScheme;
  /** JSON-encoded when it is not undefined. A string is sent as is. */
  body?: unknown;
  /** Appended to path. Undefined values are skipped. */
  query?: Record<string, string | number | undefined>;
  /** Extra headers (Authorization is ignored: use auth). */
  headers?: Record<string, string>;
}

/** A raw 2xx API response. */
export interface RawResponse {
  status: number;
  headers: Headers;
  /** The body as text. */
  body: string;
  /** The body parsed as JSON. Throws a ConnectionError when it is not JSON. */
  json<T = unknown>(): T;
}

/**
 * Client for the Anypay REST API, built from the OpenAPI document in anypay-spec.
 *
 * Every operation uses the auth scheme the spec names for it, and throws {@link NoCredentialsError} before
 * sending anything when the client lacks that credential. Use {@link Anypay.with} for a copy with other
 * credentials, for example the JWT from `account.login()`.
 *
 * ```ts
 * const anypay = new Anypay({ accessToken: process.env.ANYPAY_ACCESS_TOKEN });
 * const invoice = await anypay.invoices.create({ amount: "10.50", currency: "USD" });
 * ```
 */
export class Anypay {
  /** Invoices: create, read, list and cancel. */
  readonly invoices: InvoicesService;
  /** App-scoped payment requests (`POST /r`). */
  readonly paymentRequests: PaymentRequestsService;
  /** Prices, conversions and coins. */
  readonly prices: PricesService;
  /** Access tokens, login and the authenticated account. */
  readonly account: AccountService;
  /** Receiving addresses of the authenticated account. */
  readonly addresses: AddressesService;
  /** Webhook delivery records and manual attempts. */
  readonly webhooks: WebhooksService;
  /** Stored server events of an account or an invoice. */
  readonly events: EventsService;

  readonly #options: ClientOptions;
  readonly #baseURL: string;

  constructor(options: ClientOptions = {}) {
    this.#options = { ...options };
    this.#baseURL = (options.baseURL ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.invoices = new InvoicesService(this);
    this.paymentRequests = new PaymentRequestsService(this);
    this.prices = new PricesService(this);
    this.account = new AccountService(this);
    this.addresses = new AddressesService(this);
    this.webhooks = new WebhooksService(this);
    this.events = new EventsService(this);
  }

  /** The API base URL in use, without a trailing slash. */
  get baseURL(): string {
    return this.#baseURL;
  }

  /** Returns a copy of this client with `options` merged in. This client is not changed. */
  with(options: ClientOptions): Anypay {
    return new Anypay({ ...this.#options, ...options });
  }

  /** The canonical payment URI of an invoice on this client's base URL: `pay:?r=<base>/r/<uid>`. */
  paymentURI(uid: string): string {
    return paymentURI(this.#baseURL, uid);
  }

  /**
   * Sends a raw request with the base URL, User-Agent, timeout and the credential for `req.auth`. A non-2xx
   * answer throws an {@link APIError}. Use it for routes this library does not wrap, or to send an exact body.
   */
  async request(req: RawRequest): Promise<RawResponse> {
    const method = req.method.toUpperCase();
    const auth = req.auth ?? "none";
    let url = this.#baseURL + req.path;
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(req.query ?? {})) if (v !== undefined) qs.set(k, String(v));
    if ([...qs.keys()].length > 0) url += (req.path.includes("?") ? "&" : "?") + qs.toString();

    const headers = new Headers({ Accept: "application/json" });
    for (const [k, v] of Object.entries(req.headers ?? {})) {
      if (k.toLowerCase() !== "authorization") headers.set(k, v);
    }
    let body: string | undefined;
    if (req.body !== undefined) {
      body = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
      if (!headers.has("content-type")) headers.set("Content-Type", "application/json");
    }
    const ua = this.#options.userAgent ?? `anypay-ts/${VERSION}`;
    if (ua !== "") headers.set("User-Agent", ua);
    if (auth !== "none") {
      const cred = credentialsFor(this.#options, auth);
      if (!cred) throw new NoCredentialsError(auth);
      headers.set("Authorization", authorizationHeader(auth, cred[0], cred[1]));
    }
    this.#options.onRequest?.({ method, url, headers, body });

    const signals: AbortSignal[] = [];
    if (req.signal) signals.push(req.signal);
    const timeoutMs = this.#options.timeoutMs ?? 30_000;
    if (timeoutMs > 0) signals.push(AbortSignal.timeout(timeoutMs));
    const signal = signals.length === 0 ? undefined : signals.length === 1 ? signals[0] : anySignal(signals);

    const doFetch = this.#options.fetch ?? globalThis.fetch;
    if (typeof doFetch !== "function") {
      throw new ConnectionError(method, req.path, new Error("no fetch function: pass the fetch option"));
    }
    let res: Response;
    let text: string;
    try {
      res = await doFetch(url, { method, headers, body, signal });
      text = await res.text();
    } catch (err) {
      throw new ConnectionError(method, req.path, err);
    }
    if (res.status < 200 || res.status > 299) {
      throw new APIError(method, req.path, res.status, text, res.headers);
    }
    return {
      status: res.status,
      headers: res.headers,
      body: text,
      json<T>(): T {
        try {
          return (text === "" ? undefined : JSON.parse(text)) as T;
        } catch (err) {
          throw new ConnectionError(method, req.path, new Error(`invalid JSON in response: ${String(err)}`));
        }
      },
    };
  }

  /** @internal Sends req and returns the parsed JSON body. */
  async call<T>(req: RawRequest): Promise<T> {
    return (await this.request(req)).json<T>();
  }
}

function anySignal(signals: AbortSignal[]): AbortSignal {
  const any = (AbortSignal as unknown as { any?: (s: AbortSignal[]) => AbortSignal }).any;
  if (any) return any(signals);
  const ctrl = new AbortController();
  for (const s of signals) {
    if (s.aborted) {
      ctrl.abort(s.reason);
      break;
    }
    s.addEventListener("abort", () => ctrl.abort(s.reason), { once: true });
  }
  return ctrl.signal;
}

import { describe, expect, it } from "vitest";
import {
  Anypay,
  APIError,
  ConnectionError,
  Decimal,
  DEFAULT_BASE_URL,
  InvalidDecimalError,
  NoCredentialsError,
  VERSION,
  isAPIError,
} from "../src/index.js";
import { fakeFetch } from "./helpers.js";

const base = "https://api.test";

describe("client", () => {
  it("defaults to production and strips a trailing slash", () => {
    expect(new Anypay().baseURL).toBe(DEFAULT_BASE_URL);
    expect(new Anypay({ baseURL: "https://x.test/" }).baseURL).toBe("https://x.test");
  });

  it("refuses to send without the credential the operation needs", async () => {
    const fake = fakeFetch({ body: {} });
    const c = new Anypay({ baseURL: base, fetch: fake.fetch });
    await expect(c.invoices.create({ amount: "1" })).rejects.toBeInstanceOf(NoCredentialsError);
    await expect(c.paymentRequests.cancel("x")).rejects.toThrow(/app token/);
    await expect(c.account.me()).rejects.toThrow(/JWT/);
    await expect(c.account.createAccessToken()).rejects.toThrow(/email and password/);
    expect(fake.calls).toHaveLength(0);
  });

  it("sends no Authorization header on public routes even with credentials", async () => {
    const fake = fakeFetch({ body: { prices: [] } });
    const c = new Anypay({ baseURL: base, fetch: fake.fetch, accessToken: "tok", jwt: "j" });
    await c.prices.list();
    expect(fake.calls[0]!.headers.get("Authorization")).toBeNull();
  });

  it("with() returns a copy with other credentials and leaves the original alone", async () => {
    const fake = fakeFetch({ body: { user: { id: 7 } } });
    const c = new Anypay({ baseURL: base, fetch: fake.fetch });
    const me = await c.with({ jwt: "abc" }).account.me();
    expect(me).toEqual({ id: 7 });
    expect(fake.calls[0]!.headers.get("Authorization")).toBe("Bearer abc");
    await expect(c.account.me()).rejects.toBeInstanceOf(NoCredentialsError);
  });

  it("sends the User-Agent, Accept and Content-Type headers, and calls onRequest", async () => {
    const fake = fakeFetch({ body: { invoice: { uid: "u" } } });
    const seen: string[] = [];
    const c = new Anypay({
      baseURL: base,
      fetch: fake.fetch,
      accessToken: "t",
      onRequest: (r) => {
        seen.push(`${r.method} ${r.url}`);
        r.headers.set("X-Trace", "1");
      },
    });
    await c.invoices.create({ amount: 1 });
    const h = fake.calls[0]!.headers;
    expect(h.get("User-Agent")).toBe(`anypay-ts/${VERSION}`);
    expect(h.get("Accept")).toBe("application/json");
    expect(h.get("Content-Type")).toBe("application/json");
    expect(h.get("X-Trace")).toBe("1");
    expect(seen).toEqual([`POST ${base}/api/v1/invoices`]);

    const quiet = fakeFetch({ body: {} });
    await new Anypay({ baseURL: base, fetch: quiet.fetch, userAgent: "" }).request({ method: "GET", path: "/x" });
    expect(quiet.calls[0]!.headers.get("User-Agent")).toBeNull();
  });

  it("raw request: query, exact string body, and no Authorization override", async () => {
    const fake = fakeFetch({ body: { ok: true } });
    const c = new Anypay({ baseURL: base, fetch: fake.fetch, accessToken: "t" });
    const res = await c.request({
      method: "post",
      path: "/invoices?x=1",
      auth: "accessToken",
      body: '{"amount":"100"}',
      query: { limit: 5, skip: undefined },
      headers: { Authorization: "Bearer evil" },
    });
    expect(res.status).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    const sent = fake.calls[0]!;
    expect(sent.method).toBe("POST");
    expect(sent.url.search).toBe("?x=1&limit=5");
    expect(sent.body).toBe('{"amount":"100"}');
    expect(sent.headers.get("Authorization")).toBe("Basic dDo=");
  });

  it("wraps network failures and timeouts in ConnectionError", async () => {
    const failing = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(new Anypay({ fetch: failing }).prices.list()).rejects.toBeInstanceOf(ConnectionError);

    const slow = ((_u: unknown, init?: RequestInit) =>
      new Promise((_r, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      })) as unknown as typeof fetch;
    await expect(new Anypay({ fetch: slow, timeoutMs: 10 }).prices.list()).rejects.toBeInstanceOf(ConnectionError);
    const ctrl = new AbortController();
    const p = new Anypay({ fetch: slow, timeoutMs: 0 }).prices.list({ signal: ctrl.signal });
    ctrl.abort();
    await expect(p).rejects.toBeInstanceOf(ConnectionError);
  });

  it("decodes Boom and simple error bodies", async () => {
    const boom = fakeFetch({
      status: 400,
      body: { statusCode: 400, error: "Bad Request", message: "amount required" },
    });
    const err = await new Anypay({ fetch: boom.fetch, accessToken: "t" }).invoices
      .create({ amount: "1" })
      .catch((e: unknown) => e);
    expect(isAPIError(err, "bad_request")).toBe(true);
    expect(err).toMatchObject({ status: 400, serverMessage: "amount required", errorName: "Bad Request" });

    const simple = fakeFetch({ status: 403, body: { error: "nope" } });
    await expect(new Anypay({ fetch: simple.fetch }).prices.list()).rejects.toMatchObject({
      code: "api_error",
      serverMessage: "nope",
    });

    const text = fakeFetch({ status: 502, body: "<html>" });
    await expect(new Anypay({ fetch: text.fetch }).prices.list()).rejects.toMatchObject({
      code: "server_error",
      serverMessage: "Bad Gateway",
      json: undefined,
    });
  });
});

describe("invoices", () => {
  it("create sends the amount as a decimal string and returns the nested invoice", async () => {
    const fake = fakeFetch({ body: { invoice: { uid: "", amount: 10.5, extra: 1 }, uid: "U1" } });
    const c = new Anypay({ baseURL: base, fetch: fake.fetch, accessToken: "t" });
    const inv = await c.invoices.create({ amount: 0.00000001, currency: "BTC", external_id: "o1" });
    expect(JSON.parse(fake.calls[0]!.body!)).toEqual({ amount: "0.00000001", currency: "BTC", external_id: "o1" });
    expect(inv).toEqual({ uid: "U1", amount: 10.5, extra: 1 });
  });

  it("create rejects a bad amount before sending", async () => {
    const fake = fakeFetch({ body: {} });
    const c = new Anypay({ fetch: fake.fetch, accessToken: "t" });
    await expect(c.invoices.create({ amount: "1e5" })).rejects.toBeInstanceOf(InvalidDecimalError);
    await expect(c.invoices.create({ amount: Number.NaN })).rejects.toBeInstanceOf(InvalidDecimalError);
    expect(fake.calls).toHaveLength(0);
  });

  it("createLegacy uses POST /invoices with the exact body older clients send", async () => {
    const fake = fakeFetch({ body: { invoice: { uid: "U" } } });
    await new Anypay({ baseURL: base, fetch: fake.fetch, accessToken: "t" }).invoices.createLegacy({
      amount: "100",
      memo: "m",
    });
    expect(fake.calls[0]!.url.pathname).toBe("/invoices");
    expect(fake.calls[0]!.body).toBe('{"amount":"100","memo":"m"}');
  });

  it("get returns invoice and payment, and maps the server's 500 for an unknown uid to not_found", async () => {
    const ok = fakeFetch({ body: { invoice: { uid: "a b", status: "paid" }, payment: { txid: "t" } } });
    const c = new Anypay({ baseURL: base, fetch: ok.fetch });
    expect(await c.invoices.get("a b")).toEqual({ invoice: { uid: "a b", status: "paid" }, payment: { txid: "t" } });
    expect(ok.calls[0]!.url.pathname).toBe("/api/v1/invoices/a%20b");

    const missing = fakeFetch({ status: 500, body: { statusCode: 500, error: "Internal Server Error", message: "x" } });
    const err = await new Anypay({ fetch: missing.fetch }).invoices.get("nope").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(APIError);
    expect((err as APIError).code).toBe("not_found");
  });

  it("cancel twice reports already_cancelled after re-reading the invoice", async () => {
    const fake = fakeFetch((req) =>
      req.method === "DELETE"
        ? {
            status: 500,
            body: { statusCode: 500, error: "Internal Server Error", message: "invoice already cancelled" },
          }
        : { body: { invoice: { uid: "U", status: "cancelled" } } },
    );
    const err = await new Anypay({ fetch: fake.fetch, accessToken: "t" }).invoices.cancel("U").catch((e: unknown) => e);
    expect((err as APIError).code).toBe("already_cancelled");
    expect(fake.calls.map((c) => c.method)).toEqual(["DELETE", "GET"]);
  });

  it("list sends paging and date filters", async () => {
    const fake = fakeFetch({ body: { invoices: [{ uid: "U", status: "paid" }] } });
    const rows = await new Anypay({ baseURL: base, fetch: fake.fetch, accessToken: "t" }).invoices.list({
      limit: 10,
      offset: 20,
      createdFrom: new Date("2026-12-01T00:00:00Z"),
      createdBefore: "2026-12-02T00:00:00Z",
    });
    expect(rows).toHaveLength(1);
    expect(Object.fromEntries(fake.calls[0]!.url.searchParams)).toEqual({
      limit: "10",
      offset: "20",
      start_date_created: "2026-12-01T00:00:00.000Z",
      end_date_created: "2026-12-02T00:00:00Z",
    });
  });

  it("walletOptions asks for JSON Payment Protocol v2", async () => {
    const fake = fakeFetch({ body: { paymentOptions: [] } });
    await new Anypay({ fetch: fake.fetch }).invoices.walletOptions("U");
    expect(fake.calls[0]!.headers.get("Accept")).toBe("application/payment-options");
    expect(fake.calls[0]!.headers.get("X-Paypro-Version")).toBe("2");
  });
});

describe("payment requests", () => {
  it("wraps a single template, stringifies amounts and sends deprecated webhook/redirect as *_url", async () => {
    const fake = fakeFetch({ body: { invoice_uid: "U" } });
    const c = new Anypay({ fetch: fake.fetch, appToken: "app" });
    await c.paymentRequests.create({
      template: { currency: "BSV", chain: "BSV", to: [{ address: "1A", amount: 0.5, currency: "USD" }] },
      options: { webhook: "https://w", redirect: "https://r", memo: "m" },
    });
    expect(JSON.parse(fake.calls[0]!.body!)).toEqual({
      template: [{ currency: "BSV", chain: "BSV", to: [{ address: "1A", amount: "0.5", currency: "USD" }] }],
      options: { webhook_url: "https://w", redirect_url: "https://r", memo: "m" },
    });
    expect(fake.calls[0]!.headers.get("Authorization")).toBe(`Basic ${btoa("app:")}`);
  });
});

describe("other services", () => {
  it("call the routes the spec names", async () => {
    const fake = fakeFetch((req) => {
      const p = req.url.pathname;
      if (p === "/convert/10.5-USD/to-BSV") return { body: { conversion: { value: 1 } } };
      if (p === "/v1/api/system/coins") return { body: { coins: [{ code: "BSV" }] } };
      if (p === "/v1/api/account/addresses" && req.method === "POST") return { body: { address: { value: "1A" } } };
      if (p === "/v1/api/account/addresses") return { body: { addresses: [] } };
      if (p === "/v1/api/webhooks") return { body: { webhooks: [] } };
      if (p.endsWith("/events")) return { body: { events: [] } };
      return { body: {} };
    });
    const c = new Anypay({ baseURL: base, fetch: fake.fetch, jwt: "j", email: "e@x", password: "p" });
    expect(await c.prices.convert(Decimal.parse("10.5"), "USD", "BSV")).toEqual({ value: 1 });
    expect(await c.prices.coins()).toEqual([{ code: "BSV" }]);
    expect(await c.addresses.set({ chain: "BSV", currency: "BSV", value: "1A" })).toEqual({ value: "1A" });
    expect(await c.addresses.list()).toEqual([]);
    await c.addresses.remove("BSV");
    expect(await c.webhooks.list({ limit: 2 })).toEqual([]);
    await c.webhooks.attempt("U");
    expect(await c.events.listForAccount()).toEqual([]);
    expect(await c.events.listForInvoice("U", "desc")).toEqual([]);
    await c.account.createAccessToken();
    await c.account.login("e@x", "p");
    await c.account.requestPasswordReset("e@x");
    await c.account.payments({ offset: 5 });
    expect(fake.calls.map((r) => `${r.method} ${r.url.pathname}${r.url.search}`)).toEqual([
      "GET /convert/10.5-USD/to-BSV",
      "GET /v1/api/system/coins",
      "POST /v1/api/account/addresses",
      "GET /v1/api/account/addresses",
      "DELETE /v1/api/account/addresses/BSV",
      "GET /v1/api/webhooks?limit=2",
      "POST /v1/api/webhooks/U/attempts",
      "GET /v1/api/account/events",
      "GET /v1/api/invoices/U/events?order=desc",
      "POST /access_tokens",
      "POST /v1/api/account/login",
      "POST /v1/api/account/password-reset",
      "GET /v1/api/account/payments?offset=5",
    ]);
    const tokenCall = fake.calls[9]!;
    expect(tokenCall.headers.get("Authorization")).toBe(`Basic ${btoa("e@x:p")}`);
    expect(tokenCall.body).toBe("{}");
    expect(fake.calls[10]!.headers.get("Authorization")).toBeNull();
  });
});

describe("Decimal", () => {
  it("keeps digits, normalizes negative zero and converts numbers exactly", () => {
    expect(Decimal.parse("10.50").toString()).toBe("10.50");
    expect(Decimal.parse("-0.00").toString()).toBe("0.00");
    expect(Decimal.fromNumber(-0).toString()).toBe("0");
    expect(Decimal.fromNumber(1e21).toString()).toBe("1000000000000000000000");
    expect(Decimal.fromNumber(-2.5e-8).toString()).toBe("-0.000000025");
    expect(Decimal.parse("0.000").isZero()).toBe(true);
    expect(Decimal.parse("0.001").isZero()).toBe(false);
    expect(Decimal.parse("1.25").toNumber()).toBe(1.25);
    expect(Decimal.isDecimal("1.")).toBe(false);
    expect(() => Decimal.parse("01")).toThrow(InvalidDecimalError);
  });
});

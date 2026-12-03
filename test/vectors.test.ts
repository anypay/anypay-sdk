// Conformance tests driven by the anypay-spec test vectors in spec/vectors (copied by scripts/sync-spec.sh).
// Every vector file is run: a vector of a kind or operation this file does not know fails, so a spec sync that
// adds vectors cannot pass silently.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  Anypay,
  APIError,
  Decimal,
  InvalidDecimalError,
  NoCredentialsError,
  authorizationHeader,
  paymentURI,
  type AuthScheme,
} from "../src/index.js";
import { normalizeLegacyWebhook, parseEvent, registry } from "../src/events/index.js";
import { fakeFetch, loadVectors, specDir } from "./helpers.js";

const knownKinds = ["auth", "events", "http", "money", "normalizer", "uri"];

it("every vector folder is known", () => {
  const dirs = fs
    .readdirSync(path.join(specDir, "vectors"), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  expect(dirs).toEqual(knownKinds);
});

interface Vector {
  kind: string;
  id: string;
  operation?: string;
  input?: Record<string, unknown>;
  expected?: Record<string, unknown>;
  request?: { method: string; path: string; headers: Record<string, string>; body?: unknown };
  response?: { status: number; body: unknown };
}

describe("auth vectors", () => {
  for (const { file, vector: v } of loadVectors<Vector>("auth")) {
    it(file, () => {
      const input = v.input as { scheme: AuthScheme; username: string; password: string };
      const expected = v.expected as { header: string; value: string };
      expect(expected.header).toBe("Authorization");
      expect(authorizationHeader(input.scheme, input.username, input.password)).toBe(expected.value);
    });
  }
});

describe("money vectors", () => {
  for (const { file, vector: v } of loadVectors<Vector>("money")) {
    it(file, () => {
      const input = v.input as { wire?: number; canonical?: string };
      const expected = v.expected as { canonical?: string; error?: string };
      const run = () =>
        input.wire !== undefined ? Decimal.fromNumber(input.wire) : Decimal.parse(input.canonical as string);
      if (expected.error !== undefined) {
        expect(expected.error).toBe("invalid_decimal");
        expect(run).toThrow(InvalidDecimalError);
        return;
      }
      const d = run();
      expect(d.toString()).toBe(expected.canonical);
      // Requests carry the canonical form as a JSON string (RequestAmount).
      expect(JSON.stringify({ amount: d })).toBe(`{"amount":${JSON.stringify(expected.canonical)}}`);
      expect(Decimal.from(d.toString()).toString()).toBe(expected.canonical);
    });
  }
});

describe("uri vectors", () => {
  for (const { file, vector: v } of loadVectors<Vector>("uri")) {
    it(file, () => {
      const input = v.input as { uid: string; base: string };
      const expected = v.expected as { canonical: string };
      expect(paymentURI(input.base, input.uid)).toBe(expected.canonical);
      expect(new Anypay({ baseURL: `${input.base}/` }).paymentURI(input.uid)).toBe(expected.canonical);
    });
  }
});

type Driver = (c: Anypay, v: Vector) => Promise<unknown>;

const body = (v: Vector) => v.request?.body as never;

// Each driver calls the library for one operation with arguments taken from the vector's request.
const drivers: Record<string, Driver> = {
  createInvoice: (c, v) => c.invoices.create(body(v)),
  cancelInvoice: (c, v) => c.invoices.cancel(v.request!.path.replace("/invoices/", "")),
  createPaymentRequest: (c, v) => {
    const b: { template: never; options?: Record<string, unknown> } = body(v);
    return c.paymentRequests.create({ template: b.template, options: b.options });
  },
  cancelPaymentRequest: (c, v) => c.paymentRequests.cancel(v.request!.path.replace("/r/", "")),
  confirmInvoice: (c, v) =>
    c.invoices.confirm(v.request!.path.replace("/api/v1/invoices/", "").replace(/\/confirm$/, "")),
  listInvoices: (c) => c.invoices.list(),
};

function basicUser(h: string | undefined): string | undefined {
  if (!h?.startsWith("Basic ")) return undefined;
  return atob(h.slice(6)).split(":")[0];
}

describe("http vectors", () => {
  for (const { file, vector: v } of loadVectors<Vector>("http")) {
    it(file, async () => {
      const req = v.request!;
      const res = v.response!;
      const drive = drivers[v.operation ?? ""];
      expect(drive, `no driver for operation ${v.operation}: add one`).toBeDefined();

      const fake = fakeFetch({ status: res.status, body: res.body });
      const user = basicUser(req.headers.Authorization);
      // The operation decides which scheme is used; give the client both tokens.
      const c = new Anypay({ baseURL: "https://api.test", fetch: fake.fetch, accessToken: user, appToken: user });

      let result: unknown;
      let error: unknown;
      try {
        result = await drive!(c, v);
      } catch (err) {
        error = err;
      }

      // An error vector without credentials: the client refuses to send, so check that, then send the same
      // request raw to check how the error is decoded.
      if (!("Authorization" in req.headers) && error instanceof NoCredentialsError) {
        expect(fake.calls).toHaveLength(0);
        try {
          await c.request({ method: req.method, path: req.path });
        } catch (err) {
          error = err;
        }
      }

      const sent = fake.calls[0]!;
      expect(sent.method).toBe(req.method);
      expect(sent.url.pathname + sent.url.search).toBe(req.path);
      for (const [k, val] of Object.entries(req.headers)) expect(sent.headers.get(k), k).toBe(val);
      if (!("Authorization" in req.headers)) expect(sent.headers.get("Authorization")).toBeNull();
      if (req.body === undefined) expect(sent.body).toBeUndefined();
      else expect(JSON.parse(sent.body!)).toEqual(req.body);

      if (res.status >= 200 && res.status < 300) {
        expect(error).toBeUndefined();
        checkResult(v, result);
        return;
      }
      expect(error).toBeInstanceOf(APIError);
      const e = error as APIError;
      expect(e.status).toBe(res.status);
      const rb = res.body as { message?: string; error?: string };
      expect(e.serverMessage).toBe(rb.message || rb.error);
      const codes: Record<number, string> = { 400: "bad_request", 401: "unauthorized", 404: "not_found" };
      if (codes[res.status]) expect(e.code).toBe(codes[res.status]);
    });
  }
});

function checkResult(v: Vector, got: unknown) {
  const rb = v.response!.body as Record<string, unknown>;
  switch (v.operation) {
    case "createInvoice":
      // The created invoice is the object under `invoice`, exactly as sent.
      expect(got).toEqual(rb.invoice);
      break;
    case "cancelPaymentRequest":
      expect(got).toBeUndefined();
      break;
    default:
      // Everything else is the body exactly as sent.
      expect(got).toEqual(rb);
  }
}

describe("event vectors", () => {
  const seen = new Set<string>();
  for (const { file, vector } of loadVectors<Record<string, unknown>>("events")) {
    it(file, () => {
      const ev = parseEvent(JSON.stringify(vector));
      expect(ev).toEqual(vector);
      seen.add(ev.type);
    });
  }
  it("every registered type has a vector", () => {
    expect([...seen].sort()).toEqual(registry.events.map((e) => e.type).sort());
  });
});

describe("normalizer vectors", () => {
  for (const { file, vector: v } of loadVectors<{ input: unknown; expected: Record<string, unknown> }>("normalizer")) {
    it(file, () => {
      const input = structuredClone(v.input);
      const got = normalizeLegacyWebhook(input);
      expect(input, "normalize must not mutate its input").toEqual(v.input);
      if (v.expected.kind === "error") {
        expect({ kind: got.kind, code: "code" in got ? got.code : undefined }).toEqual(v.expected);
      } else {
        expect(got).toEqual(v.expected);
      }
    });
  }
});

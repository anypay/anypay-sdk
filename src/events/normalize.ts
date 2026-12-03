// The legacy webhook normalizer, ported from the reference implementation in anypay-spec
// (tools/normalizer-lib.mjs, spec docs/legacy-webhook-normalizer.md, PR #20). The spec's vectors in
// spec/vectors/normalizer are the tests. Keep this file a line-by-line port: change the spec first.
import { registry } from "./generated/spec.js";
import { validateDataBySchema } from "./validate.js";

/** Why a known legacy shape could not be normalized. */
export type NormalizeErrorCode = "unrecognized-shape" | "bad-decimal" | "conflicting-fields" | "schema-invalid";

/** A canonical event built from a legacy message. Wrap it in an envelope with your own id and time. */
export interface NormalizedEvent {
  kind: "event";
  type: string;
  source: string;
  subject: string;
  dataschema: string;
  data: Record<string, unknown>;
}

/**
 * The result of {@link normalizeLegacyWebhook}:
 *
 * - `event`: a legacy message mapped to a canonical event type and data.
 * - `canonical`: the input was already a CloudEvent.
 * - `raw`: a shape the normalizer knows but does not map (unknown topic, untyped payload, unmapped status).
 * - `error`: a known shape that cannot be normalized.
 */
export type NormalizeResult =
  | NormalizedEvent
  | { kind: "canonical"; event: Record<string, unknown> }
  | { kind: "raw"; reason: "unknown-topic" | "untyped-payload" | "unmapped-status"; topic?: string; raw: unknown }
  | { kind: "error"; code: NormalizeErrorCode; message: string };

const DECIMAL_RE = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/;

type Sections = { quote: boolean; payment: boolean; confirmation: boolean };

// Which parts of the canonical data each event type carries (spec section "Field mapping").
const SECTIONS: Record<string, Sections> = {
  "invoice.created": { quote: true, payment: false, confirmation: false },
  "invoice.paid": { quote: false, payment: true, confirmation: false },
  "invoice.cancelled": { quote: false, payment: false, confirmation: false },
  "payment.confirming": { quote: false, payment: true, confirmation: false },
  "payment.confirmed": { quote: false, payment: true, confirmation: true },
  "payment.failed": { quote: false, payment: true, confirmation: false },
};

// Flat invoice row status -> legacy topic, and the payment.status the row implies.
const FLAT_STATUS: Record<string, { topic: string; paymentStatus: string | null }> = {
  paid: { topic: "invoice.paid", paymentStatus: "paid" },
  confirming: { topic: "payment.confirming", paymentStatus: "confirming" },
  cancelled: { topic: "invoice.cancelled", paymentStatus: null },
};

type Obj = Record<string, unknown>;

class NormalizeError extends Error {
  constructor(
    readonly code: NormalizeErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const isObject = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);
const has = (o: unknown, k: string): boolean =>
  isObject(o) && Object.prototype.hasOwnProperty.call(o, k) && o[k] !== null && o[k] !== undefined;

function toDecimal(value: unknown, field: string): string {
  if (typeof value === "string") {
    if (!DECIMAL_RE.test(value))
      throw new NormalizeError("bad-decimal", `${field}: "${value}" is not a decimal string`);
    return value;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new NormalizeError("bad-decimal", `${field}: expected a number or decimal string`);
  }
  if (Object.is(value, -0)) return "0";
  const s = String(value);
  const m = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/.exec(s);
  if (!m) return s;
  const sign = m[1] ?? "";
  const int = m[2] ?? "";
  const frac = m[3] ?? "";
  const exp = Number(m[4]);
  const digits = int + frac;
  const point = int.length + exp;
  let out: string;
  if (point <= 0) out = `0.${"0".repeat(-point)}${digits}`;
  else if (point >= digits.length) out = digits + "0".repeat(point - digits.length);
  else out = `${digits.slice(0, point)}.${digits.slice(point)}`;
  out = out.replace(/^0+(?=\d)/, "");
  if (out.includes(".")) out = out.replace(/0+$/, "").replace(/\.$/, "");
  return sign + out;
}

function pick(obj: Obj, canonical: string, legacy: string, field: string): unknown {
  const a = has(obj, canonical) ? obj[canonical] : undefined;
  const b = has(obj, legacy) ? obj[legacy] : undefined;
  if (a !== undefined && b !== undefined && a !== b) {
    throw new NormalizeError("conflicting-fields", `${field}: ${canonical} and ${legacy} are both set and differ`);
  }
  return a !== undefined ? a : b;
}

function copyIds(src: Obj, data: Obj): void {
  for (const key of ["account_id", "app_id"]) {
    if (has(src, key)) data[key] = src[key];
  }
}

function buildData(topic: string, payload: Obj): Obj {
  const sections = SECTIONS[topic] as Sections;
  const inv = isObject(payload.invoice) ? payload.invoice : {};
  const invoice: Obj = {};
  if (has(inv, "uid")) invoice.uid = inv.uid;
  if (has(inv, "status")) invoice.status = inv.status;
  if (sections.quote && isObject(inv.quote)) {
    const quote: Obj = {};
    const amount = pick(inv.quote, "amount", "value", "invoice.quote.amount");
    if (amount !== undefined) quote.amount = toDecimal(amount, "invoice.quote.amount");
    if (has(inv.quote, "currency")) quote.currency = inv.quote.currency;
    invoice.quote = quote;
  }
  const data: Obj = { invoice };
  if (sections.payment && isObject(payload.payment)) {
    const p = payload.payment;
    const payment: Obj = {};
    for (const key of ["chain", "currency"]) if (has(p, key)) payment[key] = p[key];
    const txid = pick(p, "txid", "hash", "payment.txid");
    if (txid !== undefined) payment.txid = txid;
    if (has(p, "status")) payment.status = p.status;
    data.payment = payment;
  }
  if (sections.confirmation && isObject(payload.confirmation)) {
    const c = payload.confirmation;
    const confirmation: Obj = {};
    if (has(c, "hash")) confirmation.hash = c.hash;
    if (has(c, "height")) confirmation.height = c.height;
    data.confirmation = confirmation;
  }
  copyIds(payload, data);
  return data;
}

function flatToPayload(row: Obj, paymentStatus: string | null): Obj {
  const payload: Obj = { invoice: { uid: row.uid, status: row.status } };
  if (paymentStatus) {
    const payment: Obj = { status: paymentStatus };
    const chain = has(row, "chain") ? row.chain : row.currency;
    if (chain !== undefined && chain !== null) payment.chain = chain;
    if (has(row, "currency")) payment.currency = row.currency;
    const txid = pick(row, "txid", "hash", "payment.txid");
    if (txid !== undefined) payment.txid = txid;
    payload.payment = payment;
  }
  copyIds(row, payload);
  return payload;
}

function registrationFor(topic: string) {
  return registry.events.find((e) => "legacy_topic" in e && e.legacy_topic === topic);
}

function eventFor(topic: string, payload: Obj): NormalizedEvent {
  const ev = registrationFor(topic);
  if (!ev) throw new Error(`unreachable: ${topic} has no registration`);
  const data = buildData(topic, payload);
  const dataschema = `${registry.schema_base_url}${ev.schema}`;
  const problem = validateDataBySchema(dataschema, data);
  if (problem) throw new NormalizeError("schema-invalid", `${ev.type}: ${problem}`);
  const subject = (data.invoice as Obj).uid as string;
  return { kind: "event", type: ev.type, source: ev.source, subject, dataschema, data };
}

function knownTopic(topic: string): boolean {
  return Object.prototype.hasOwnProperty.call(SECTIONS, topic) && registrationFor(topic) !== undefined;
}

/**
 * Turns one parsed legacy webhook message into a canonical event (spec `docs/legacy-webhook-normalizer.md`).
 * It accepts the three shapes the server sends today: a CloudEvent (returned as is), a typed
 * `{topic, payload}` message, and a flat invoice row. It never changes its input, drops personal data and
 * secrets, and validates the result against the registered schema.
 *
 * Webhooks are not signed: before acting on the result, re-read the invoice with `client.invoices.get`.
 */
export function normalizeLegacyWebhook(input: unknown): NormalizeResult {
  try {
    if (!isObject(input)) throw new NormalizeError("unrecognized-shape", "input is not a JSON object");

    if (has(input, "specversion")) return { kind: "canonical", event: input };

    if (typeof input.topic === "string" && has(input, "payload")) {
      const topic = input.topic;
      let payload = input.payload;
      // The double publish in amqp.ts nests the envelope once: {topic, payload: {topic, payload}}.
      if (isObject(payload) && payload.topic === topic && has(payload, "payload")) payload = payload.payload;
      if (!knownTopic(topic)) return { kind: "raw", reason: "unknown-topic", topic, raw: input };
      if (!isObject(payload) || !isObject(payload.invoice)) {
        return { kind: "raw", reason: "untyped-payload", topic, raw: input };
      }
      return eventFor(topic, payload);
    }

    if (typeof input.uid === "string" && typeof input.status === "string" && !has(input, "topic")) {
      const map = FLAT_STATUS[input.status];
      if (!map || !knownTopic(map.topic)) return { kind: "raw", reason: "unmapped-status", raw: input };
      return eventFor(map.topic, flatToPayload(input, map.paymentStatus));
    }

    throw new NormalizeError(
      "unrecognized-shape",
      "not a CloudEvent, a {topic, payload} message or a flat invoice row",
    );
  } catch (e) {
    if (e instanceof NormalizeError) return { kind: "error", code: e.code, message: e.message };
    throw e;
  }
}

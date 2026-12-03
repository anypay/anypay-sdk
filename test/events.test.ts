import { describe, expect, it } from "vitest";
import {
  EventError,
  createEvent,
  dataSchemaURL,
  eventTypes,
  isEventOfType,
  lookupEventType,
  normalizeLegacyWebhook,
  parseEvent,
  registry,
  validateData,
  type InvoicePaidV1,
} from "../src/events/index.js";

const paid: InvoicePaidV1 = {
  invoice: { uid: "F28WujS5X", status: "paid" },
  payment: { chain: "BSV", currency: "BSV", txid: "f3".repeat(32), status: "confirming" },
};

describe("events", () => {
  it("uses the com.anypayx namespace for every registered type", () => {
    expect(eventTypes().length).toBeGreaterThan(0);
    for (const e of eventTypes()) expect(e.type).toMatch(/^com\.anypayx\.[a-z]+\.[a-z]+\.v\d+$/);
  });

  it("createEvent fills the envelope from the registry and validates", () => {
    const ev = createEvent({ type: "com.anypayx.invoice.paid.v1", id: "e1", time: new Date(0), data: paid });
    expect(ev).toMatchObject({
      specversion: "1.0",
      source: lookupEventType("com.anypayx.invoice.paid.v1")!.source,
      subject: "F28WujS5X",
      time: "1970-01-01T00:00:00.000Z",
      dataschema: dataSchemaURL("com.anypayx.invoice.paid.v1"),
    });
    expect(parseEvent(ev)).toEqual(ev);
  });

  it("isEventOfType narrows data", () => {
    const ev = parseEvent(createEvent({ type: "com.anypayx.invoice.paid.v1", id: "e1", data: paid }));
    if (!isEventOfType(ev, "com.anypayx.invoice.paid.v1")) throw new Error("wrong type");
    expect(ev.data.payment.txid).toBe(paid.payment.txid);
  });

  it("rejects bad JSON, envelopes, unknown types, schema mismatches and bad data", () => {
    const good = createEvent({ type: "com.anypayx.invoice.paid.v1", id: "e1", data: paid });
    const code = (input: unknown) => {
      try {
        parseEvent(input);
      } catch (e) {
        return (e as EventError).code;
      }
      return "ok";
    };
    expect(code("{")).toBe("invalid_json");
    expect(code({ ...good, specversion: "0.3" })).toBe("invalid_envelope");
    expect(code({ ...good, type: "com.anypay.invoice.paid.v1" })).toBe("invalid_envelope");
    expect(code({ ...good, type: "com.anypayx.invoice.exploded.v1" })).toBe("unknown_type");
    expect(code({ ...good, dataschema: "https://example.com/x.json" })).toBe("dataschema_mismatch");
    expect(code({ ...good, data: { invoice: { uid: "x", status: "paid" } } })).toBe("invalid_data");
    expect(() => createEvent({ type: "com.anypayx.nope.v1" as never, id: "x", data: {} as never })).toThrow(EventError);
  });

  it("validateData reports problems", () => {
    expect(validateData("com.anypayx.invoice.paid.v1", paid)).toBeUndefined();
    expect(validateData("com.anypayx.invoice.paid.v1", {})).toMatch(/invoice/);
    expect(validateData("com.anypayx.nope.v1", {})).toMatch(/not registered/);
  });

  it("the registry carries the legacy topic of each core event", () => {
    const topics = registry.events.flatMap((e) => ("legacy_topic" in e ? [e.legacy_topic] : []));
    expect(topics.sort()).toEqual([
      "invoice.cancelled",
      "invoice.created",
      "invoice.paid",
      "payment.confirmed",
      "payment.confirming",
      "payment.failed",
    ]);
  });

  it("normalizer output wraps into a valid event", () => {
    const res = normalizeLegacyWebhook({ uid: "U1", status: "paid", currency: "BSV", hash: "ab".repeat(32) });
    if (res.kind !== "event") throw new Error(res.kind);
    const ev = parseEvent({
      specversion: "1.0",
      id: "n1",
      source: res.source,
      type: res.type,
      time: "2026-12-03T00:00:00Z",
      subject: res.subject,
      dataschema: res.dataschema,
      data: res.data,
    });
    expect(ev.type).toBe("com.anypayx.invoice.paid.v1");
    expect(normalizeLegacyWebhook([1])).toMatchObject({ kind: "error", code: "unrecognized-shape" });
  });
});

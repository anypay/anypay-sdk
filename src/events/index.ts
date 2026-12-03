/**
 * The Anypay CloudEvents contract from anypay-spec: the envelope, the registry of event types
 * (`com.anypayx.<resource>.<action>.v<N>`), a generated type for each type's data, validation against the
 * spec's JSON Schemas, and the legacy webhook normalizer.
 *
 * ```ts
 * import { parseEvent, isEventOfType } from "@anypay/client/events";
 *
 * const ev = parseEvent(body); // checks the envelope and the data against its schema
 * if (isEventOfType(ev, "com.anypayx.invoice.paid.v1")) console.log(ev.data.payment.txid);
 * ```
 *
 * @module
 */
import { registry } from "./generated/spec.js";
import { envelopeProblem, validateDataBySchema } from "./validate.js";
import type { EventDataMap, EventType } from "./generated/types.js";

export type * from "./generated/types.js";
export { registry } from "./generated/spec.js";
export { validateDataBySchema } from "./validate.js";
export {
  normalizeLegacyWebhook,
  type NormalizeResult,
  type NormalizeErrorCode,
  type NormalizedEvent,
} from "./normalize.js";

/** One entry of the event registry. */
export type Registration = (typeof registry.events)[number];

/** A CloudEvents 1.0 envelope in structured JSON mode, as the spec's envelope.schema.json describes it. */
export interface CloudEvent<D = unknown, T extends string = string> {
  specversion: "1.0";
  id: string;
  source: string;
  type: T;
  time: string;
  subject?: string;
  datacontenttype?: "application/json";
  dataschema?: string;
  data: D;
  traceparent?: string;
  actor?: string;
  env?: "production" | "staging" | "development" | "test";
}

/** A CloudEvent of a registered type, with its typed data. */
export type AnypayEvent<T extends EventType = EventType> = { [K in T]: CloudEvent<EventDataMap[K], K> }[T];

/** Why an event was rejected. */
export type EventErrorCode =
  "invalid_json" | "invalid_envelope" | "unknown_type" | "dataschema_mismatch" | "invalid_data";

/** An event that does not meet the contract. */
export class EventError extends Error {
  constructor(
    readonly code: EventErrorCode,
    message: string,
  ) {
    super(`anypay: ${code}: ${message}`);
    this.name = "EventError";
  }
}

/** All registered event types. */
export function eventTypes(): readonly Registration[] {
  return registry.events;
}

/** The registration of an event type, or undefined. */
export function lookupEventType(type: string): Registration | undefined {
  return registry.events.find((e) => e.type === type);
}

/** The data schema URL of a registered type: schema_base_url plus the schema file name. */
export function dataSchemaURL(type: EventType): string {
  const reg = lookupEventType(type);
  if (!reg) throw new EventError("unknown_type", `${type} is not registered`);
  return registry.schema_base_url + reg.schema;
}

/**
 * Checks `data` against the schema of a registered event type. Returns undefined when it is valid, otherwise
 * a description of the problems.
 */
export function validateData(type: string, data: unknown): string | undefined {
  const url = dataSchemaURLOf(type);
  if (!url) return `${type} is not registered`;
  return validateDataBySchema(url, data);
}

function dataSchemaURLOf(type: string): string | undefined {
  const reg = lookupEventType(type);
  return reg ? registry.schema_base_url + reg.schema : undefined;
}

/** Checks only the envelope. Throws an {@link EventError} with code `invalid_envelope`. */
export function validateEnvelope(ev: unknown): asserts ev is CloudEvent {
  const problem = envelopeProblem(ev);
  if (problem) throw new EventError("invalid_envelope", problem);
}

/**
 * Checks an event fully: the envelope, that its type is registered, that `dataschema` (when present) names
 * the registered schema, and the data against that schema. Throws an {@link EventError}.
 */
export function validateEvent(ev: unknown): asserts ev is AnypayEvent {
  validateEnvelope(ev);
  const url = dataSchemaURLOf(ev.type);
  if (!url) throw new EventError("unknown_type", `${ev.type} is not registered`);
  if (ev.dataschema !== undefined && ev.dataschema !== url) {
    throw new EventError("dataschema_mismatch", `dataschema ${ev.dataschema} is not ${url}`);
  }
  const problem = validateDataBySchema(url, ev.data);
  if (problem) throw new EventError("invalid_data", `${ev.type}: ${problem}`);
}

/**
 * Parses and fully validates an event (see {@link validateEvent}). `input` is the JSON text or the parsed
 * object.
 */
export function parseEvent(input: string | unknown): AnypayEvent {
  let ev: unknown = input;
  if (typeof input === "string") {
    try {
      ev = JSON.parse(input);
    } catch (err) {
      throw new EventError("invalid_json", String(err));
    }
  }
  validateEvent(ev);
  return ev;
}

/** Narrows an event to one type, so that `ev.data` is typed. */
export function isEventOfType<T extends EventType>(ev: CloudEvent, type: T): ev is AnypayEvent<T> {
  return ev.type === type;
}

/** Input of {@link createEvent}. */
export interface CreateEventInput<T extends EventType> {
  type: T;
  /** Unique per source. */
  id: string;
  data: EventDataMap[T];
  /** Default: now. */
  time?: Date | string;
  /** Default: the invoice uid in data, when there is one. */
  subject?: string;
  /** Default: the source registered for the type. */
  source?: string;
  traceparent?: string;
  actor?: string;
  env?: CloudEvent["env"];
}

/** Builds a valid event of a registered type, with `dataschema` set from the registry. Throws an {@link EventError}. */
export function createEvent<T extends EventType>(input: CreateEventInput<T>): AnypayEvent<T> {
  const reg = lookupEventType(input.type);
  if (!reg) throw new EventError("unknown_type", `${input.type} is not registered`);
  const time = input.time instanceof Date ? input.time.toISOString() : (input.time ?? new Date().toISOString());
  const invoice = (input.data as { invoice?: { uid?: unknown } }).invoice;
  const subject = input.subject ?? (typeof invoice?.uid === "string" ? invoice.uid : undefined);
  const ev: CloudEvent = {
    specversion: "1.0",
    id: input.id,
    source: input.source ?? reg.source,
    type: input.type,
    time,
    ...(subject !== undefined ? { subject } : {}),
    datacontenttype: "application/json",
    dataschema: registry.schema_base_url + reg.schema,
    data: input.data,
    ...(input.traceparent !== undefined ? { traceparent: input.traceparent } : {}),
    ...(input.actor !== undefined ? { actor: input.actor } : {}),
    ...(input.env !== undefined ? { env: input.env } : {}),
  };
  validateEvent(ev);
  return ev as AnypayEvent<T>;
}

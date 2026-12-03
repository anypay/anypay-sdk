import { Ajv2020 } from "ajv/dist/2020.js";
import formatsModule from "ajv-formats";
import type { ValidateFunction } from "ajv";
import { dataSchemas, envelopeSchema } from "./generated/spec.js";

let ajv: Ajv2020 | undefined;
let validateEnvelopeFn: ValidateFunction | undefined;
const dataValidators = new Map<string, ValidateFunction>();

function getAjv(): Ajv2020 {
  if (!ajv) {
    ajv = new Ajv2020({ allErrors: true, strict: false });
    const addFormats = ((formatsModule as unknown as { default?: unknown }).default ?? formatsModule) as (
      a: Ajv2020,
    ) => void;
    addFormats(ajv);
    for (const schema of Object.values(dataSchemas)) ajv.addSchema(schema);
    validateEnvelopeFn = ajv.compile(envelopeSchema);
  }
  return ajv;
}

function describe(fn: ValidateFunction): string {
  return (fn.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message ?? "is invalid"}`).join("; ");
}

/** Checks `data` against the data schema with the given URL ($id). */
export function validateDataBySchema(schemaURL: string, data: unknown): string | undefined {
  let fn = dataValidators.get(schemaURL);
  if (!fn) {
    fn = getAjv().getSchema(schemaURL);
    if (!fn) return `no schema ${schemaURL}`;
    dataValidators.set(schemaURL, fn);
  }
  return fn(data) ? undefined : describe(fn);
}

/** @internal Describes what is wrong with an envelope, or undefined. */
export function envelopeProblem(ev: unknown): string | undefined {
  getAjv();
  const fn = validateEnvelopeFn as ValidateFunction;
  return fn(ev) ? undefined : describe(fn);
}

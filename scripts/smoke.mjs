// Loads the built package (dist/) through its ESM and CJS entry points and runs a few calls. CI runs it on the
// oldest supported Node version, which the dev tooling cannot run on.
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const data = { invoice: { uid: "U", status: "cancelled" } };

for (const [kind, root, events] of [
  ["esm", await import("@anypay/client"), await import("@anypay/client/events")],
  ["cjs", require("@anypay/client"), require("@anypay/client/events")],
]) {
  const ev = events.createEvent({ type: "com.anypayx.invoice.cancelled.v1", id: "x", data });
  assert.equal(events.parseEvent(JSON.stringify(ev)).type, "com.anypayx.invoice.cancelled.v1");
  assert.equal(events.normalizeLegacyWebhook({ uid: "U", status: "cancelled" }).kind, "event");
  assert.equal(root.Decimal.fromNumber(1e-8).toString(), "0.00000001");
  const fetch = async () => new Response(JSON.stringify({ invoice: { uid: "U", status: "paid" } }));
  const got = await new root.Anypay({ fetch }).invoices.get("U");
  assert.equal(got.invoice.status, "paid");
  console.log(`${kind} ok on node ${process.version}`);
}

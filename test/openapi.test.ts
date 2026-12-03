// Every operation in the OpenAPI document must be either wrapped by this library or skipped with a reason, so
// a spec sync that adds an operation fails here until someone decides. Same lists as anypay-go's
// openapi_test.go, so the two clients cover the same operations.
import fs from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { expect, it } from "vitest";
import { Anypay } from "../src/index.js";
import { specDir } from "./helpers.js";

const wrapped: Record<string, string> = {
  createInvoice: "invoices.create",
  createInvoiceDeprecated: "invoices.createLegacy",
  getInvoice: "invoices.get",
  listInvoices: "invoices.list",
  cancelInvoice: "invoices.cancel",
  createInvoiceNote: "invoices.addNote",
  getInvoicePaymentOptions: "invoices.paymentOptions",
  confirmInvoice: "invoices.confirm",
  getInvoicePayment: "invoices.payment",
  listInvoiceEvents: "events.listForInvoice",
  listPaymentOptions: "invoices.walletOptions",
  createPaymentRequest: "paymentRequests.create",
  cancelPaymentRequest: "paymentRequests.cancel",
  listPrices: "prices.list",
  getPriceHistory: "prices.history",
  convertPrice: "prices.convert",
  listBaseCurrencies: "prices.baseCurrencies",
  listCoins: "prices.coins",
  listWebhooks: "webhooks.list",
  attemptWebhook: "webhooks.attempt",
  registerAccount: "account.register",
  login: "account.login",
  requestPasswordReset: "account.requestPasswordReset",
  getMyAccount: "account.me",
  createAccessToken: "account.createAccessToken",
  listAccountEvents: "events.listForAccount",
  listPayments: "account.payments",
  listAddresses: "addresses.list",
  setAddress: "addresses.set",
  removeAddress: "addresses.remove",
};

const skipped: Record<string, string> = {
  createInvoiceV1: "JWT variant of createInvoice; same input. Add when a client needs it.",
  getInvoiceV1: "Server bug: the handler ignores the path uid. The spec says do not use.",
  getPaymentRequest: "Wallet protocol negotiation (BIP70/BIP270/JSON); not a merchant API.",
  postPaymentProtocolR: "Wallet payment protocol step; not a merchant API.",
  postPaymentProtocol: "Wallet payment protocol step; not a merchant API.",
};

const doc = parse(fs.readFileSync(path.join(specDir, "openapi", "anypay.yaml"), "utf8")) as {
  paths: Record<string, Record<string, { operationId?: string }>>;
};
const inSpec = new Set(
  Object.values(doc.paths)
    .flatMap((item) => Object.values(item))
    .map((op) => op?.operationId)
    .filter((id): id is string => typeof id === "string"),
);

it("every spec operation is wrapped or skipped", () => {
  const missing = [...inSpec].filter((id) => !(id in wrapped) && !(id in skipped)).sort();
  expect(missing, "add these to wrapped (with a method) or skipped (with a reason)").toEqual([]);
});

it("every listed operation is still in the spec", () => {
  const stale = [...Object.keys(wrapped), ...Object.keys(skipped)].filter((id) => !inSpec.has(id)).sort();
  expect(stale).toEqual([]);
});

it("every wrapped method exists", () => {
  const c = new Anypay() as unknown as Record<string, Record<string, unknown>>;
  for (const [id, method] of Object.entries(wrapped)) {
    const [service, name] = method.split(".") as [string, string];
    expect(typeof c[service]?.[name], `${id} -> ${method}`).toBe("function");
  }
});

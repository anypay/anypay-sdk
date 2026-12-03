// Creates an invoice and prints its payment URI, then reads it back.
//
//   ANYPAY_ACCESS_TOKEN=... npx tsx examples/create-invoice.ts 10.50 USD
import { Anypay, isAPIError } from "../src/index.js";

const [amount = "1.00", currency = "USD"] = process.argv.slice(2);
const anypay = new Anypay({ accessToken: process.env.ANYPAY_ACCESS_TOKEN });

try {
  const invoice = await anypay.invoices.create({ amount, currency });
  console.log(`invoice ${invoice.uid}: ${anypay.paymentURI(invoice.uid)}`);
  const { invoice: got } = await anypay.invoices.get(invoice.uid);
  console.log(`status: ${got.status}`);
} catch (err) {
  if (isAPIError(err)) {
    console.error(`Anypay answered ${err.status}: ${err.serverMessage}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}

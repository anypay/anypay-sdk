# Test vectors

Language-neutral fixtures that every Anypay client must pass, so the clients stay in lockstep. Part of
[#6](https://github.com/anypay/anypay-spec/issues/6).

| Folder | What a client does with it |
| --- | --- |
| `events/` | Full CloudEvents envelopes. Validate the envelope and `data` against the registered schema. Checked by `npm run events:lint`. |
| `http/` | Send `request` (method, path, headers, body) and expect `response` (status, body). The response body must match the OpenAPI response of `operation`. |
| `uri/` | Build the payment URI from `input` (`uid`, `chain`, `base`). The client result must equal `expected.canonical` (`pay:?r={base}/r/{uid}`, D3). `expected.server` is what the server puts in `invoice.uri` today. |
| `auth/` | Build the `Authorization` header from `input`. Token schemes are `Basic base64("<uid>:")`. |
| `money/` | `input.wire` is a REST JSON number: convert it to the canonical decimal string. `input.canonical` must round-trip unchanged, or be rejected with `invalid_decimal`. |

Webhook vectors (raw legacy body in, normalized event out) belong to the legacy-normalizer work in
[#15](https://github.com/anypay/anypay-spec/issues/15) and are added there.

## Rules

- Every file in `http/`, `uri/`, `auth/` and `money/` matches [`vector.schema.json`](vector.schema.json), and its `kind`
  equals its folder.
- `id` is unique and starts with the kind, for example `http-cancel-invoice`.
- `source` says where the expected behavior comes from: a server `file:line`, an OpenAPI component or a decision.
- No real keys, tokens or customer data. Token uids are fake (`00000000-0000-4000-8000-0000000000xx`), emails use
  `example.com`, and ids such as account 1177 are the ones already printed in the server's public README.
  `npm run events:test` scans every vector for emails outside `example.*`, JWTs, private keys, API keys and secret
  fields with a value.

## Adding a vector

1. Copy a vector from the same folder and give it a new file name and `id`.
2. Set `source` to the server line or decision the behavior comes from.
3. For `http/`, use an `operation` that exists in `openapi/anypay.yaml`. If the response does not match the OpenAPI
   schema, fix the OpenAPI document (with an `x-source`) in the same PR.
4. Run `npm run events:test`.

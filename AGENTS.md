# Working on anypay-ts

- The contract lives in [anypay-spec](https://github.com/anypay/anypay-spec). Never edit `spec/`, `src/generated/` or
  `src/events/generated/` by hand: change the spec, then run `scripts/sync-spec.sh` and commit the result together
  with `SPEC.lock`.
- Keep the API in step with anypay-go and anypay-php: same operations, same credential per operation, same error
  cases. `test/openapi.test.ts` uses the same wrapped and skipped lists as anypay-go's `openapi_test.go`.
- Green before push: run `npm run check` (generate and diff, typecheck, eslint, prettier, vitest, build) and push only
  when it passes. CI minutes cost money.
- A new spec operation fails `test/openapi.test.ts` until it is wrapped or listed as skipped with a reason. A new
  vector fails `test/vectors.test.ts` until it has a driver.
- Money is never a float on the wire: request amounts are decimal strings. `src/events/normalize.ts` is a
  line-by-line port of the spec's `tools/normalizer-lib.mjs`; change the spec first.
- The package is `@anypay/client` on npm. No tags, releases or publishing without Steven's explicit approval.
  Conventional commit prefixes in PR titles.

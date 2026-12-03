#!/usr/bin/env bash
# Copy the contract files this library is built from out of an anypay-spec
# checkout, then regenerate the TypeScript that is derived from them.
#
#   scripts/sync-spec.sh /path/to/anypay-spec "<what was checked out>"
#
# The second argument is free text recorded in SPEC.lock, for example
# "main@abc1234" or "feat/test-vectors@9bc2612 + feat/server-events@7d50953".
# Never edit the files under spec/ by hand: change anypay-spec and sync again.
set -euo pipefail

src="${1:?usage: sync-spec.sh <anypay-spec checkout> <ref description>}"
ref="${2:?usage: sync-spec.sh <anypay-spec checkout> <ref description>}"
root="$(cd "$(dirname "$0")/.." && pwd)"

test -f "$src/events/registry.yaml" || { echo "not an anypay-spec checkout: $src" >&2; exit 1; }
test -f "$src/openapi/anypay.yaml" || { echo "no openapi/anypay.yaml in $src" >&2; exit 1; }

rm -rf "$root/spec"
mkdir -p "$root/spec/openapi" "$root/spec/events/schemas"
cp "$src/openapi/anypay.yaml" "$root/spec/openapi/"
cp "$src/events/registry.yaml" "$src/events/envelope.schema.json" "$root/spec/events/"
cp "$src"/events/schemas/*.json "$root/spec/events/schemas/"
cp -R "$src/vectors" "$root/spec/vectors"

commit="$(git -C "$src" rev-parse HEAD 2>/dev/null || echo unknown)"
cat > "$root/SPEC.lock" <<EOF
# Contract snapshot this library is built from. Written by scripts/sync-spec.sh.
repository: https://github.com/anypay/anypay-spec
ref: $ref
commit: $commit
synced: $(date -u +%Y-%m-%dT%H:%M:%SZ)
EOF

(cd "$root" && npm run generate)
echo "synced anypay-spec ($ref, $commit)"

#!/usr/bin/env bash
# Run only after the locked six-file rehearsal in the same disposable CI job.
set -euo pipefail
umask 077
test "${CI:-}" = true && test "${GITHUB_ACTIONS:-}" = true || exit 1
test -z "${VERCEL_ENV:-}"
test "$(git -C app rev-parse HEAD)" = c2c3711ad729f7a4895e9829f1b5344255ea7297
test "$(git -C candidate rev-parse HEAD)" = d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000
export DEMOTEST23_WEB_URL="$NEXT_PUBLIC_SITE_URL" RESEND_API_KEY=""
export PO_CONFIRMATION_SECRET="$(openssl rand -hex 32)"
echo "::add-mask::$PO_CONFIRMATION_SECRET"
local_keys="$RUNNER_TEMP/v1-chrome.env"
cleanup() {
  if [[ -n "${server:-}" ]]; then kill "$server" || true; fi
  rm -f "$local_keys" "$RUNNER_TEMP"/{demotest23-personas.json,demotest23-psql-vars.sql,rfqh14-2-tokens.json,rfqh14-2-psql-vars.sql,v1-next.log}
}
trap cleanup EXIT
(cd candidate && supabase status -o env) > "$local_keys"
source "$local_keys"
test "$API_URL" = "$NEXT_PUBLIC_SUPABASE_URL"
echo "::add-mask::${ANON_KEY:?}"
echo "::add-mask::${SERVICE_ROLE_KEY:?}"
export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$ANON_KEY"
cd app/apps/web
npm ci --no-audit --no-fund
npm install --no-save --no-package-lock playwright@1.56.1
npx playwright install --with-deps chrome
DEMOTEST23_LOCAL_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY" SUPABASE_URL="$NEXT_PUBLIC_SUPABASE_URL" node tests/demotest23-seed-auth.mjs
fixture() {
  PGPASSWORD=postgres psql -X -h 127.0.0.1 -p 54322 -U postgres -d postgres -v ON_ERROR_STOP=1 \
    -f "$RUNNER_TEMP/demotest23-psql-vars.sql" "${@:2}" -f "../../supabase/tests/$1.sql"
}
fixture demotest2_3_chrome_seed
node tests/rfqh14-2-prepare-portal.mjs
fixture rfqh14_2_chrome_procurement_seed -f "$RUNNER_TEMP/rfqh14-2-psql-vars.sql"
npm run dev -- --hostname 127.0.0.1 --port 3000 > "$RUNNER_TEMP/v1-next.log" 2>&1 &
server=$!
for i in {1..60}; do
  if curl -fs --max-time 8 "$NEXT_PUBLIC_SITE_URL/login" >/dev/null; then break; fi
  kill -0 "$server"
  sleep 3
done
curl -fs --max-time 15 "$NEXT_PUBLIC_SITE_URL/login" >/dev/null
node tests/demotest23-chrome-auth.mjs
node tests/rfqh14-2-chrome-procurement.mjs
fixture rfqh14_2b_chrome_po_approval_seed
node tests/rfqh14-2b-chrome-po-approver.mjs
fixture rfqh14_2b_assert_po_browser
echo V1_LOCKED_BATCH_RFQ_PO_PASS

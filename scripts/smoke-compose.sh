#!/usr/bin/env bash
# The runbook's smoke checks against a running stack (docs/operations/deployment.md), through the web container the way a person reaches it:
# liveness, readiness, version, the web app's shell, its version marker, and an API call routed through the web proxy.
#
#   scripts/smoke-compose.sh [base-url] [expected-commit]       default base url http://127.0.0.1:8080
#
# Waits up to three minutes for readiness, then checks everything and lists every failure. It sends no credentials and changes nothing.
set -uo pipefail

BASE="${1:-http://127.0.0.1:8080}"
EXPECTED="${2:-}"
failures=0

fail() { echo "FAIL: $*" >&2; failures=$((failures + 1)); }
pass() { echo "ok:   $*"; }
status() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$1" || true; }
body() { curl -s --max-time 10 "$1" || true; }
content_type() { curl -s -o /dev/null -w '%{content_type}' --max-time 10 "$1" || true; }

echo "Waiting for $BASE/health/ready"
for _ in $(seq 1 60); do
  [ "$(status "$BASE/health/ready")" = "200" ] && break
  sleep 3
done

[ "$(status "$BASE/health/live")" = "200" ] && pass "/health/live answers 200" || fail "/health/live did not answer 200"

ready="$(body "$BASE/health/ready")"
if [ "$(status "$BASE/health/ready")" = "200" ] && [[ "$ready" == *'"migrations":"current"'* ]]; then pass "/health/ready: database ok, migrations current"
else fail "/health/ready is not ready: $ready"; fi

version="$(body "$BASE/health/version")"
if [[ "$version" == *'"service":"constructopx-api"'* ]]; then pass "/health/version answers"; else fail "/health/version did not answer as the API: $version"; fi
if [ -n "$EXPECTED" ]; then
  [[ "$version" == *"\"commit\":\"$EXPECTED\""* ]] && pass "the API reports commit $EXPECTED" || fail "the API does not report commit $EXPECTED: $version"
fi

root="$(body "$BASE/")"
[[ "$root" == *"<app-root"* ]] && pass "the web root serves the app" || fail "the web root did not serve the app"

# The content security policy refuses inline scripts, so a page that needs one to switch its stylesheet on would render unstyled.
if [[ "$root" == *'media="print"'* ]] || echo "$root" | grep -Eq '<script[^>]*>[^<]'; then
  fail "the web root holds an inline script or a stylesheet left at media=print, which the content security policy blocks"
else pass "the web root has no inline script and its stylesheet loads without one"; fi

marker="$(body "$BASE/version.json")"
if [[ "$marker" == *'"service":"constructopx-web"'* ]]; then pass "/version.json answers"; else fail "/version.json did not answer as the web server: $marker"; fi
if [ -n "$EXPECTED" ]; then
  [[ "$marker" == *"\"commit\":\"$EXPECTED\""* ]] && pass "the web server reports commit $EXPECTED" || fail "the web server does not report commit $EXPECTED: $marker"
fi

# Through the proxy to the API and its database: an anonymous answer, and a protected route that refuses with JSON, never with the app's HTML page.
setup="$(body "$BASE/api/identity/setup-status")"
if [ "$(status "$BASE/api/identity/setup-status")" = "200" ] &&
    [[ "$setup" =~ '"needsSetup"':[[:space:]]*(true|false) ]] &&
    [[ "$setup" =~ '"setupCodeRequired"':[[:space:]]*(true|false) ]]; then
    pass "/api/identity/setup-status reaches the API through the proxy"
else
    fail "/api/identity/setup-status did not answer: $setup"
fi
# The anti-forgery cookie is issued over https only: the way a browser arrives through the TLS proxy it is issued, and plain http is
# refused in plain words, never with a server error.
csrf_https="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 -H 'X-Forwarded-Proto: https' "$BASE/api/identity/csrf" || true)"
csrf_http="$(status "$BASE/api/identity/csrf")"
[ "$csrf_https" = "204" ] && pass "/api/identity/csrf issues the anti-forgery cookie for an https request" || fail "/api/identity/csrf answered $csrf_https for an https request; expected 204"
case "$csrf_http" in 204|400) pass "/api/identity/csrf over plain http answers $csrf_http, not a server error" ;; *) fail "/api/identity/csrf over plain http answered $csrf_http" ;; esac

# The proxy in front of this container says who the person is. nginx must believe it (or every person shares one sign-in allowance and
# one address in the activity log), and an address from outside must not read the readiness detail.
# A deployment with no proxy in front sets CONSTRUCTOPX_UPSTREAM_PROXY=127.0.0.1 (believe nobody); there is nothing to check then.
if [ "${CONSTRUCTOPX_UPSTREAM_PROXY:-}" = "127.0.0.1" ]; then
  pass "no proxy is trusted (CONSTRUCTOPX_UPSTREAM_PROXY=127.0.0.1), so the forwarded-address check is skipped"
else
  outside="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 -H 'X-Forwarded-For: 198.51.100.7' "$BASE/health/ready" || true)"
  [ "$outside" = "403" ] && pass "a caller the proxy reports as outside is refused /health/ready" ||
    fail "/health/ready answered $outside to a caller the proxy reports as 198.51.100.7; set CONSTRUCTOPX_UPSTREAM_PROXY to the address this proxy connects from, or run this check with CONSTRUCTOPX_UPSTREAM_PROXY=127.0.0.1 if no proxy is in front (docs/operations/deployment.md, Topology)"
fi

code="$(status "$BASE/api/projects")"
type="$(content_type "$BASE/api/projects")"
if [ "$code" = "401" ] && [[ "$type" == *json* ]]; then pass "/api/projects refuses an anonymous caller with 401 JSON"
else fail "/api/projects answered $code ($type); expected 401 JSON"; fi

if [ "$failures" -gt 0 ]; then echo "$failures check(s) failed." >&2; exit 1; fi
echo "All smoke checks passed."

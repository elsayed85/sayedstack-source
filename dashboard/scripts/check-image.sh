#!/usr/bin/env bash
# Runs IMAGE the way production does (read-only, no capabilities) and checks what nginx serves:
# health, the SPA fallback, cache headers and the security headers. Usage: scripts/check-image.sh IMAGE
set -Eeuo pipefail

image="${1:?usage: scripts/check-image.sh IMAGE}"
name="dashboard-check-$$"
failures=0

docker run -d --rm --name "$name" --read-only --tmpfs /tmp --cap-drop ALL \
  --security-opt no-new-privileges -p 127.0.0.1::8080 "$image" >/dev/null
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
port="$(docker port "$name" 8080/tcp | head -1 | sed 's/.*://')"
base="http://127.0.0.1:$port"

for _ in $(seq 1 30); do
  curl -fsS "$base/health" >/dev/null 2>&1 && break
  sleep 0.5
done

check() {
  local what="$1"
  shift
  if "$@"; then
    printf 'ok    %s\n' "$what"
  else
    printf 'FAIL  %s\n' "$what" >&2
    failures=$((failures + 1))
  fi
}
header() { curl -sS -o /dev/null -D - "$1" | tr -d '\r' | grep -i "^$2:" | head -1 | cut -d' ' -f2-; }
status() { curl -sS -o /dev/null -w '%{http_code}' "$1"; }

asset="$(curl -fsS "$base/" | grep -o '/assets/[^"]*\.js' | head -1)"

check "/health answers ok" test "$(curl -fsS "$base/health")" = ok
check "a deep link serves the app" sh -c "curl -fsS '$base/content/posts/x' | grep -q '<div id=\"root\">'"
check "a missing asset is a 404, not the app" test "$(status "$base/assets/missing.js")" = 404
check "index.html is not cached" test "$(header "$base/content/posts/x" cache-control)" = no-cache
check "assets are cached for a year" test "$(header "$base$asset" cache-control)" = "public, max-age=31536000, immutable"
check "CSP is strict on the app" sh -c "header() { curl -sS -o /dev/null -D - \"\$1\" | tr -d '\r' | grep -i \"^\$2:\" | cut -d' ' -f2-; }; header '$base/content/posts/x' content-security-policy | grep -q \"script-src 'self';.*frame-ancestors 'none'\""
check "CSP frames only the site (draft previews)" sh -c "header() { curl -sS -o /dev/null -D - \"\$1\" | tr -d '\r' | grep -i \"^\$2:\" | cut -d' ' -f2-; }; header '$base/content/posts/x' content-security-policy | grep -q \"frame-src https://sayedstack.com;\""
check "CSP is sent with assets too" test -n "$(header "$base$asset" content-security-policy)"
check "no nginx version" test "$(header "$base/" server)" = nginx
check "permissions policy" test -n "$(header "$base/" permissions-policy)"
check "the container writes only to /tmp" test "$(docker inspect -f '{{.HostConfig.ReadonlyRootfs}}' "$name")" = true

if ((failures)); then
  docker logs "$name" >&2 || true
  printf '%d check(s) failed.\n' "$failures" >&2
  exit 1
fi
printf 'All image checks passed.\n'

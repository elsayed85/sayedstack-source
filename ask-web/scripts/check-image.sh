#!/usr/bin/env bash
set -Eeuo pipefail
image="${1:?Image name required}"
container="$(docker run -d --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges --memory 256m --cpus 0.25 -p 127.0.0.1::4322 "$image")"
trap 'docker rm -f "$container" >/dev/null' EXIT
port="$(docker port "$container" 4322/tcp | sed 's/.*://')"
for attempt in {1..30}; do
  if curl --fail --silent "http://127.0.0.1:$port/health" >/dev/null; then break; fi
  sleep 2
done
curl --fail --silent "http://127.0.0.1:$port/health"
headers="$(curl --silent --dump-header - --output /dev/null "http://127.0.0.1:$port/t")"
grep -qi 'Referrer-Policy: no-referrer' <<<"$headers"
grep -qi 'Content-Security-Policy:.*default-src' <<<"$headers"
test "$(docker exec "$container" id -u)" != 0

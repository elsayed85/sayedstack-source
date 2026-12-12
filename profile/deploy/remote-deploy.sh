#!/usr/bin/env bash
set -Eeuo pipefail

app_dir="${APP_DIR:-/opt/sayedstack/apps/profile}"
public_health_url="${PUBLIC_HEALTH_URL:-https://sayedstack.com/}"
wait_timeout="${WAIT_TIMEOUT_SECONDS:-120}"
public_attempts="${PUBLIC_HEALTH_ATTEMPTS:-12}"
public_delay="${PUBLIC_HEALTH_DELAY_SECONDS:-10}"

cd "$app_dir"

compose() {
  docker compose --env-file .image.env -f compose.yml "$@"
}

show_failure_context() {
  compose ps || true
  compose logs --tail=100 || true
}

check_public_health() {
  local attempt
  for ((attempt = 1; attempt <= public_attempts; attempt++)); do
    if curl --fail --silent --show-error --max-time 10 "$public_health_url" >/dev/null; then
      return 0
    fi
    if ((attempt < public_attempts)); then
      sleep "$public_delay"
    fi
  done
  return 1
}

activate_current_revision() {
  compose pull \
    && compose up -d --remove-orphans --wait --wait-timeout "$wait_timeout" \
    && check_public_health
}

rollback() {
  if [[ -f compose.previous.yml && -f .image.env.previous ]]; then
    printf 'Deployment failed; restoring the previous revision.\n' >&2
    cp -p compose.previous.yml compose.yml
    cp -p .image.env.previous .image.env
    compose pull || true
    if compose up -d --remove-orphans --wait --wait-timeout "$wait_timeout"; then
      printf 'Previous revision restored successfully.\n' >&2
      return 0
    fi
    printf 'Automatic rollback failed. Manual intervention is required.\n' >&2
    show_failure_context
    return 1
  fi

  printf 'First deployment failed; no previous revision exists.\n' >&2
  compose down || true
}

if [[ ! -s compose.yml.next || ! -s .image.env.next ]]; then
  printf 'Candidate compose.yml.next or .image.env.next is missing.\n' >&2
  exit 1
fi

umask 077
if [[ -f compose.yml ]]; then
  cp -p compose.yml compose.previous.yml
fi
if [[ -f .image.env ]]; then
  cp -p .image.env .image.env.previous
fi
if [[ ! -e .env ]]; then
  : >.env
fi
chmod 600 .env .image.env.next
mv compose.yml.next compose.yml
mv .image.env.next .image.env

if activate_current_revision; then
  printf 'Deployment healthy: %s\n' "$public_health_url"
  exit 0
fi

printf 'Candidate revision did not become healthy.\n' >&2
show_failure_context
rollback || true
exit 1

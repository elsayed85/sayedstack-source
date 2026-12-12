#!/usr/bin/env bash
set -Eeuo pipefail

app_dir="${APP_DIR:-/opt/sayedstack/apps/content}"
public_health_url="${PUBLIC_HEALTH_URL:-https://api.sayedstack.com/ops/content/health}"
wait_timeout="${WAIT_TIMEOUT_SECONDS:-120}"
public_attempts="${PUBLIC_HEALTH_ATTEMPTS:-12}"
public_delay="${PUBLIC_HEALTH_DELAY_SECONDS:-10}"
pull_attempts="${PULL_ATTEMPTS:-4}"
pull_delay="${PULL_RETRY_DELAY_SECONDS:-5}"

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

# A registry download can be reset mid-transfer (seen on the VPS's IPv6 path to
# ghcr.io). Docker keeps finished layers, so another pull continues where the
# last one stopped. Waits double between attempts: 5 s, 10 s, 20 s by default.
pull_images() {
  local attempt delay="$pull_delay"
  for ((attempt = 1; attempt <= pull_attempts; attempt++)); do
    if compose pull; then
      return 0
    fi
    if ((attempt < pull_attempts)); then
      printf 'Image pull failed (attempt %d of %d); retrying in %d s.\n' "$attempt" "$pull_attempts" "$delay" >&2
      sleep "$delay"
      delay=$((delay * 2))
    fi
  done
  printf 'Pulling the new image failed after %d attempts.\n' "$pull_attempts" >&2
  return 1
}

# Optional migration hook. An app opts in by declaring a Compose service named
# `migrate` under the `migrate` profile (so `up` never starts it). It runs once
# from the new image before the new containers start. Migrations must work with
# the previous release too (expand/contract), because a rollback restores the
# old image without undoing the schema.
run_migrations() {
  local services
  # Capture first: piping into `grep -q` could end the pipe early, and a
  # Compose error must abort the deploy rather than look like "no migrations".
  if ! services="$(compose --profile migrate config --services)"; then
    printf 'Could not read the Compose configuration.\n' >&2
    return 1
  fi
  if ! grep -qx migrate <<<"$services"; then
    return 0
  fi
  printf 'Running database migrations from the new image.\n'
  if compose run --rm migrate; then
    return 0
  fi
  printf 'Migrations failed; the new revision was not started.\n' >&2
  return 1
}

activate_current_revision() {
  pull_images || return 1
  run_migrations || return 1
  if ! compose up -d --remove-orphans --wait --wait-timeout "$wait_timeout"; then
    printf 'The new containers did not become healthy within %d s.\n' "$wait_timeout" >&2
    return 1
  fi
  if ! check_public_health; then
    printf 'The public health check failed: %s\n' "$public_health_url" >&2
    return 1
  fi
}

rollback() {
  if [[ -f compose.previous.yml && -f .image.env.previous ]]; then
    printf 'Deployment failed; restoring the previous revision.\n' >&2
    cp -p compose.previous.yml compose.yml
    cp -p .image.env.previous .image.env
    pull_images || true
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

printf 'The new revision was not activated.\n' >&2
show_failure_context
rollback || true
exit 1

#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
secrets_file="$repo_root/secrets/monitoring.env"

if [[ ! -f "$secrets_file" ]]; then
  printf 'Missing %s. Run make telegram-secrets first.\n' "$secrets_file" >&2
  exit 1
fi

installer_command="$(pbpaste)"
marker='GCLOUD_RW_API_KEY="'
if [[ "$installer_command" != *"$marker"* ]]; then
  printf 'Clipboard does not contain the Grafana Alloy installer command.\n' >&2
  exit 1
fi

grafana_token="${installer_command#*${marker}}"
grafana_token="${grafana_token%%\"*}"
if [[ -z "$grafana_token" ]]; then
  printf 'Could not extract the Grafana Cloud token.\n' >&2
  exit 1
fi

temporary_file="$(mktemp "$repo_root/secrets/monitoring.env.XXXXXX")"
trap 'rm -f "$temporary_file"' EXIT
chmod 600 "$temporary_file"
awk '!/^GRAFANA_CLOUD_RW_API_KEY=/' "$secrets_file" >"$temporary_file"
printf 'GRAFANA_CLOUD_RW_API_KEY=%s\n' "$grafana_token" >>"$temporary_file"
mv "$temporary_file" "$secrets_file"
trap - EXIT
chmod 600 "$secrets_file"

unset installer_command grafana_token
printf 'Added the Grafana Cloud collector token to %s without printing it.\n' "$secrets_file"

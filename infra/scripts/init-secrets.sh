#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
secrets_file="$repo_root/secrets/platform.env"

if [[ -e "$secrets_file" ]]; then
  printf 'Refusing to overwrite %s\n' "$secrets_file" >&2
  exit 1
fi

read -r -s -p 'Paste the Cloudflare DNS token: ' cloudflare_token
printf '\n'

if [[ -z "$cloudflare_token" ]]; then
  printf 'The token cannot be empty.\n' >&2
  exit 1
fi

postgres_password="$(openssl rand -base64 48 | tr -d '\n')"
redis_password="$(openssl rand -base64 48 | tr -d '\n')"

umask 077
cat >"$secrets_file" <<EOF
ACME_EMAIL=elsayedkamal581999@gmail.com
CF_DNS_API_TOKEN=$cloudflare_token
POSTGRES_ADMIN_USER=platform_admin
POSTGRES_ADMIN_PASSWORD=$postgres_password
REDIS_PASSWORD=$redis_password
EOF

unset cloudflare_token postgres_password redis_password
printf 'Created %s with mode 600.\n' "$secrets_file"

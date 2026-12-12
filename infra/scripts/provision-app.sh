#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
app_name=""
prepare_only=false

usage() {
  printf '%s\n' \
    'Usage: provision-app.sh --name NAME [--prepare-only]' \
    '' \
    'Creates stable per-application PostgreSQL credentials, provisions the' \
    'database on the VPS, and updates only the managed DATABASE_URL block in' \
    'the application server-side .env file.'
}

while (($#)); do
  case "$1" in
    --name) app_name="${2:-}"; shift 2 ;;
    --prepare-only) prepare_only=true; shift ;;
    --help|-h) usage; exit 0 ;;
    *) printf 'Unknown argument: %s\n' "$1" >&2; usage >&2; exit 1 ;;
  esac
done

if [[ ! "$app_name" =~ ^[a-z][a-z0-9-]{1,48}[a-z0-9]$ ]]; then
  printf 'Invalid name: use 3-50 lowercase letters, numbers, or hyphens.\n' >&2
  exit 1
fi

secrets_dir="${SAYEDSTACK_APP_SECRETS_DIR:-$repo_root/secrets/apps}"
secret_file="$secrets_dir/$app_name.env"
database_slug="${app_name//-/_}"
database_name="app_${database_slug}"
database_user="app_${database_slug}_user"

mkdir -p "$secrets_dir"
chmod 700 "$secrets_dir"

if [[ -e "$secret_file" ]]; then
  for required_key in APP_NAME POSTGRES_DB POSTGRES_USER POSTGRES_PASSWORD DATABASE_URL; do
    if ! grep -q "^${required_key}=" "$secret_file"; then
      printf 'Existing secret file is missing %s: %s\n' "$required_key" "$secret_file" >&2
      exit 1
    fi
  done
  if ! grep -Fxq "APP_NAME=$app_name" "$secret_file"; then
    printf 'Existing secret file belongs to a different application.\n' >&2
    exit 1
  fi
  if ! grep -Fxq "POSTGRES_DB=$database_name" "$secret_file" \
    || ! grep -Fxq "POSTGRES_USER=$database_user" "$secret_file"; then
    printf 'Existing database or role name does not match %s.\n' "$app_name" >&2
    exit 1
  fi
  chmod 600 "$secret_file"
  printf 'Reusing existing database credentials for %s.\n' "$app_name"
else
  password="$(openssl rand -hex 32)"
  umask 077
  printf '%s\n' \
    "APP_NAME=$app_name" \
    "POSTGRES_DB=$database_name" \
    "POSTGRES_USER=$database_user" \
    "POSTGRES_PASSWORD=$password" \
    "DATABASE_URL=postgresql://$database_user:$password@postgres:5432/$database_name" \
    >"$secret_file"
  chmod 600 "$secret_file"
  unset password
  printf 'Created stable database credentials for %s in %s.\n' "$app_name" "$secret_file"
fi

if [[ "$prepare_only" == true ]]; then
  printf 'Credential preparation complete; server provisioning skipped.\n'
  exit 0
fi

ansible_playbook="$repo_root/.venv/bin/ansible-playbook"
if [[ ! -x "$ansible_playbook" ]]; then
  printf 'Missing Ansible environment. Run make install-tools first.\n' >&2
  exit 1
fi

export ANSIBLE_CONFIG="$repo_root/ansible/ansible.cfg"
"$ansible_playbook" \
  -i "$repo_root/ansible/inventory/hosts.yml" \
  "$repo_root/ansible/playbooks/provision-app.yml" \
  --extra-vars "app_name=$app_name"

printf 'Provisioned database and server-side DATABASE_URL for %s.\n' "$app_name"

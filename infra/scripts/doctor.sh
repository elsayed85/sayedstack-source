#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
failed=0

check_command() {
  if command -v "$1" >/dev/null 2>&1; then
    printf 'ok  %s\n' "$1"
  else
    printf 'missing  %s\n' "$1"
    failed=1
  fi
}

check_command ssh
check_command openssl

if [[ -x "$repo_root/.venv/bin/ansible-playbook" ]]; then
  printf 'ok  .venv/bin/ansible-playbook\n'
else
  printf 'missing  .venv/bin/ansible-playbook (run make install-tools)\n'
  failed=1
fi

# ansible-core 2.15 runs on Python 3.9 to 3.11.
if "$repo_root/.venv/bin/python" -c 'import sys; sys.exit(not (3, 9) <= sys.version_info[:2] <= (3, 11))' 2>/dev/null; then
  printf 'ok  .venv Python\n'
else
  printf 'wrong  .venv Python (needs 3.9 to 3.11; run make install-tools)\n'
  failed=1
fi

for required in \
  "$repo_root/ansible/inventory/hosts.yml" \
  "$repo_root/secrets/platform.env" \
  "$repo_root/secrets/backup.env"; do
  if [[ -f "$required" ]]; then
    printf 'ok  %s\n' "${required#"$repo_root/"}"
  else
    printf 'missing  %s\n' "${required#"$repo_root/"}"
    failed=1
  fi
done

for secret_file in platform.env backup.env; do
  if [[ -f "$repo_root/secrets/$secret_file" ]] && grep -q 'replace-with' "$repo_root/secrets/$secret_file"; then
    printf 'invalid  secrets/%s still contains placeholders\n' "$secret_file"
    failed=1
  fi
done

exit "$failed"


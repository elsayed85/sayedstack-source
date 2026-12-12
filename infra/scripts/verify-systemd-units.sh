#!/usr/bin/env bash
# Checks the backup and alert systemd units with systemd-analyze, the same
# parser the server uses. Needs Linux with systemd 250 or newer (CI runs it on
# ubuntu-24.04). The units have no template variables, so they are checked as
# they are, inside a throwaway root with stub programs.
set -euo pipefail

repo=$(cd "$(dirname "$0")/.." && pwd)
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT

units="$root/etc/systemd/system"
mkdir -p "$units" "$root/usr/local/bin" "$root/etc/sayedstack-backup" "$root/etc/sayedstack-monitoring"

for template in "$repo"/ansible/roles/database_backup/templates/*.service.j2 \
  "$repo"/ansible/roles/database_backup/templates/*.timer.j2 \
  "$repo"/ansible/roles/monitoring/templates/sayedstack-alert@.service.j2; do
  name=$(basename "$template" .j2)
  if grep -q '{[{%]' "$template"; then
    echo "$name uses template variables; render it before verifying" >&2
    exit 1
  fi
  cp "$template" "$units/$name"
done

for program in sayedstack-db-backup sayedstack-notify; do
  printf '#!/bin/sh\n' >"$root/usr/local/bin/$program"
  chmod 755 "$root/usr/local/bin/$program"
done
touch "$root/etc/sayedstack-backup/backup.env" "$root/etc/sayedstack-monitoring/telegram.env"

# systemd's own targets, and docker.service, which the backup requires.
mkdir -p "$root/usr/lib/systemd"
cp -R /usr/lib/systemd/system "$root/usr/lib/systemd/system"
# Some links lead outside the copied directory (dracut's units, on GitHub's
# runners). Inside the root they break: use the file the host resolves them
# to, or drop them when the host has none either.
find -L "$root/usr/lib/systemd/system" -type l -not -path '*.wants/*' -not -path '*.requires/*' |
  while read -r link; do
    host_path=${link#"$root"}
    rm "$link"
    if [ -f "$host_path" ]; then cp "$host_path" "$link"; fi
  done
# Drop .wants and .requires entries whose unit is still missing.
find -L "$root/usr/lib/systemd/system" -type l -delete
if [ ! -e "$root/usr/lib/systemd/system/docker.service" ]; then
  printf '[Service]\nExecStart=/bin/true\n' >"$units/docker.service"
fi

cd "$units"
# The alert template is checked through the instance OnFailure= starts.
# systemd skips settings it cannot parse with only a warning and exit status
# 0, so any output counts as a failure.
output=$(systemd-analyze verify --root="$root" --man=no \
  sayedstack-db-backup.service sayedstack-db-backup.timer \
  sayedstack-db-backup-check.service sayedstack-db-backup-check.timer \
  sayedstack-alert@sayedstack-db-backup.service.service 2>&1) || status=$?
if [ -n "$output" ] || [ "${status:-0}" -ne 0 ]; then
  printf '%s\n' "${output//$root/}" >&2
  exit 1
fi
echo "systemd units are valid"

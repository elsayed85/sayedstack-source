#!/usr/bin/env bash
# Exercise a generated deploy/remote-deploy.sh against a fake docker and curl.
set -euo pipefail

generated=${1:?Pass a generated application directory.}
fixture_root="$(mktemp -d)"
trap 'rm -rf "$fixture_root"' EXIT
fake_bin="$fixture_root/bin"
test_log="$fixture_root/docker.log"
mkdir -p "$fake_bin"

# Logs every call with the image tag active at that moment. Behaviour:
#   FAKE_SERVICES          printed for `config --services`
#   FAKE_FAIL_UP_CANDIDATE `up` fails while the candidate image is active
#   FAKE_FAIL_MIGRATION    `run --rm migrate` fails
#   FAKE_FAIL_CONFIG       `config --services` fails
cat >"$fake_bin/docker" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
image="$(cat .image.env 2>/dev/null || true)"
printf '%s | %s\n' "$*" "$image" >>"$TEST_LOG"
case " $* " in
  *" config --services "*)
    [[ -z "${FAKE_FAIL_CONFIG:-}" ]] || exit 1
    printf '%b\n' "${FAKE_SERVICES:-api}"
    ;;
  *" run --rm migrate "*) [[ -z "${FAKE_FAIL_MIGRATION:-}" ]] ;;
  *" up "*)
    if [[ -n "${FAKE_FAIL_UP_CANDIDATE:-}" && "$image" == 'IMAGE_TAG=candidate' ]]; then
      exit 1
    fi
    ;;
esac
EOF

cat >"$fake_bin/curl" <<'EOF'
#!/usr/bin/env bash
exit 0
EOF

chmod 755 "$fake_bin/docker" "$fake_bin/curl"
export TEST_LOG="$test_log"

fail() {
  printf 'remote-deploy test failed: %s\n' "$1" >&2
  exit 1
}

# prepare_app NAME [with-previous]: create an app directory holding a candidate.
prepare_app() {
  local dir="$fixture_root/$1"
  mkdir -p "$dir"
  if [[ "${2:-}" == with-previous ]]; then
    printf 'previous compose\n' >"$dir/compose.yml"
    printf 'IMAGE_TAG=previous\n' >"$dir/.image.env"
    printf 'APP_SECRET=preserved\n' >"$dir/.env"
  fi
  printf 'candidate compose\n' >"$dir/compose.yml.next"
  printf 'IMAGE_TAG=candidate\n' >"$dir/.image.env.next"
  : >"$test_log"
  printf '%s' "$dir"
}

deploy() {
  PATH="$fake_bin:$PATH" \
    APP_DIR="$1" \
    PUBLIC_HEALTH_ATTEMPTS=1 \
    WAIT_TIMEOUT_SECONDS=1 \
    "$generated/deploy/remote-deploy.sh" >/dev/null 2>&1
}

# line_of PATTERN: first log line number matching PATTERN, or nothing.
line_of() {
  { grep -n -- "$1" "$test_log" || true; } | head -n 1 | cut -d: -f1
}

# A candidate that never becomes healthy is rolled back.
app_dir="$(prepare_app rollback with-previous)"
if FAKE_FAIL_UP_CANDIDATE=1 deploy "$app_dir"; then
  fail 'a failed candidate reported success'
fi
test "$(cat "$app_dir/compose.yml")" = 'previous compose' || fail 'compose.yml not restored'
test "$(cat "$app_dir/.image.env")" = 'IMAGE_TAG=previous' || fail '.image.env not restored'
test "$(cat "$app_dir/.env")" = 'APP_SECRET=preserved' || fail '.env was modified'
test "$(cat "$app_dir/.image.env.previous")" = 'IMAGE_TAG=previous' || fail 'no previous image saved'
test "$(grep -c ' up ' "$test_log")" -ge 2 || fail 'previous revision not restarted'

# A failed first deployment stops the candidate; there is nothing to restore.
first_dir="$(prepare_app first-deployment)"
if FAKE_FAIL_UP_CANDIDATE=1 deploy "$first_dir"; then
  fail 'a failed first deployment reported success'
fi
test -f "$first_dir/.env" || fail '.env not created'
test ! -e "$first_dir/.image.env.previous" || fail 'unexpected previous image'
grep -q ' down' "$test_log" || fail 'failed first deployment not stopped'

# A declared migrate service runs after pull and before up.
migrate_dir="$(prepare_app migrate with-previous)"
FAKE_SERVICES='api\nmigrate' deploy "$migrate_dir" || fail 'deployment with migrations failed'
pull_line="$(line_of ' pull ')"
migrate_line="$(line_of ' run --rm migrate ')"
up_line="$(line_of ' up ')"
test -n "$migrate_line" || fail 'migrations did not run'
grep -q ' run --rm migrate .*| IMAGE_TAG=candidate$' "$test_log" \
  || fail 'migrations did not use the candidate image'
((pull_line < migrate_line && migrate_line < up_line)) || fail 'migrations ran out of order'

# A failed migration aborts before the candidate starts and restores the files.
failed_dir="$(prepare_app failed-migration with-previous)"
if FAKE_SERVICES='api\nmigrate' FAKE_FAIL_MIGRATION=1 deploy "$failed_dir"; then
  fail 'a failed migration reported success'
fi
if grep -q ' up .*| IMAGE_TAG=candidate$' "$test_log"; then
  fail 'the candidate started after a failed migration'
fi
test "$(cat "$failed_dir/compose.yml")" = 'previous compose' || fail 'compose.yml not restored'
test "$(cat "$failed_dir/.image.env")" = 'IMAGE_TAG=previous' || fail '.image.env not restored'

# An unreadable Compose file aborts instead of silently skipping migrations.
broken_dir="$(prepare_app broken-config with-previous)"
if FAKE_FAIL_CONFIG=1 deploy "$broken_dir"; then
  fail 'a deployment with an unreadable Compose file reported success'
fi
if grep -q ' up .*| IMAGE_TAG=candidate$' "$test_log"; then
  fail 'the candidate started although its Compose file could not be read'
fi

# Without a migrate service nothing extra runs.
plain_dir="$(prepare_app no-migrations with-previous)"
deploy "$plain_dir" || fail 'plain deployment failed'
if grep -q ' run ' "$test_log"; then
  fail 'a migration ran without a migrate service'
fi

printf 'remote-deploy tests passed.\n'

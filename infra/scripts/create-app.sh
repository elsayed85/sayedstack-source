#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
template_root="$repo_root/templates/app"

app_name=""
target=""
owner="elsayed85"
image=""
domain=""
port="8000"
health_path="/health"
memory_limit="512M"
cpu_limit="0.50"

usage() {
  printf '%s\n' \
    'Usage: create-app.sh --name NAME --target PATH [options]' \
    '' \
    'Required:' \
    '  --name NAME          Lowercase application and subdomain name' \
    '  --target PATH        New or existing project directory' \
    '' \
    'Options:' \
    '  --owner OWNER        GitHub owner (default: elsayed85)' \
    '  --image IMAGE        GHCR image name (default: application name)' \
    '  --domain DOMAIN      Public hostname (default: NAME.sayedstack.com)' \
    '  --port PORT          Internal application port (default: 8000)' \
    '  --health-path PATH   HTTP health endpoint (default: /health)' \
    '  --memory LIMIT       Container memory limit (default: 512M)' \
    '  --cpus LIMIT         Container CPU limit (default: 0.50)' \
    '  --help               Show this help'
}

while (($#)); do
  case "$1" in
    --name) app_name="${2:-}"; shift 2 ;;
    --target) target="${2:-}"; shift 2 ;;
    --owner) owner="${2:-}"; shift 2 ;;
    --image) image="${2:-}"; shift 2 ;;
    --domain) domain="${2:-}"; shift 2 ;;
    --port) port="${2:-}"; shift 2 ;;
    --health-path) health_path="${2:-}"; shift 2 ;;
    --memory) memory_limit="${2:-}"; shift 2 ;;
    --cpus) cpu_limit="${2:-}"; shift 2 ;;
    --help|-h) usage; exit 0 ;;
    *) printf 'Unknown argument: %s\n' "$1" >&2; usage >&2; exit 1 ;;
  esac
done

if [[ -z "$app_name" || -z "$target" ]]; then
  usage >&2
  exit 1
fi

if [[ ! "$app_name" =~ ^[a-z][a-z0-9-]{1,48}[a-z0-9]$ ]]; then
  printf 'Invalid name: use 3-50 lowercase letters, numbers, or hyphens.\n' >&2
  exit 1
fi
if [[ ! "$owner" =~ ^[A-Za-z0-9][A-Za-z0-9-]{0,38}$ ]]; then
  printf 'Invalid GitHub owner.\n' >&2
  exit 1
fi
if [[ ! "$port" =~ ^[0-9]+$ ]] || ((port < 1024 || port > 65535)); then
  printf 'Port must be between 1024 and 65535.\n' >&2
  exit 1
fi
if [[ ! "$health_path" =~ ^/[A-Za-z0-9._~/%:@+-]*$ ]]; then
  printf 'Health path must be a safe absolute URL path.\n' >&2
  exit 1
fi
if [[ ! "$memory_limit" =~ ^[1-9][0-9]*(K|M|G)$ ]]; then
  printf 'Memory must look like 256M, 1G, or 1024M.\n' >&2
  exit 1
fi
if [[ ! "$cpu_limit" =~ ^(0[.]([0-9][1-9]|[1-9][0-9]?)|[1-9][0-9]*([.][0-9]{1,2})?)$ ]]; then
  printf 'CPU limit must be a positive number such as 0.50 or 1.\n' >&2
  exit 1
fi

image="${image:-$app_name}"
domain="${domain:-$app_name.sayedstack.com}"
if [[ ! "$image" =~ ^[a-z0-9][a-z0-9._-]{0,127}$ ]]; then
  printf 'Invalid GHCR image name.\n' >&2
  exit 1
fi
if [[ ! "$domain" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?[.])+[a-z]{2,63}$ ]]; then
  printf 'Invalid domain name.\n' >&2
  exit 1
fi

managed_files=(
  Dockerfile
  compose.production.yml
  .dockerignore
  .env.example
  requirements.txt
  app/main.py
  .github/workflows/deploy.yml
  deploy/remote-deploy.sh
  DEPLOYMENT.md
)

collisions=()
for relative_path in "${managed_files[@]}"; do
  if [[ -e "$target/$relative_path" ]]; then
    collisions+=("$relative_path")
  fi
done
if ((${#collisions[@]})); then
  printf 'Refusing to overwrite existing project files:\n' >&2
  printf '  %s\n' "${collisions[@]}" >&2
  exit 1
fi

mkdir -p "$target/app" "$target/.github/workflows" "$target/deploy"

render() {
  local source=$1
  local destination=$2
  local content
  content="$(<"$source")"
  content="${content//REPLACE_APP/$app_name}"
  content="${content//REPLACE_OWNER/$owner}"
  content="${content//REPLACE_IMAGE/$image}"
  content="${content//REPLACE_DOMAIN/$domain}"
  content="${content//REPLACE_PORT/$port}"
  content="${content//REPLACE_HEALTH_PATH/$health_path}"
  content="${content//REPLACE_MEMORY/$memory_limit}"
  content="${content//REPLACE_CPUS/$cpu_limit}"
  printf '%s\n' "$content" >"$destination"
}

render "$template_root/python/Dockerfile" "$target/Dockerfile"
render "$template_root/python/compose.yml" "$target/compose.production.yml"
render "$template_root/python/dockerignore" "$target/.dockerignore"
render "$template_root/python/env.example" "$target/.env.example"
render "$template_root/python/requirements.txt" "$target/requirements.txt"
render "$template_root/python/main.py" "$target/app/main.py"
render "$template_root/deploy.yml" "$target/.github/workflows/deploy.yml"
render "$template_root/remote-deploy.sh" "$target/deploy/remote-deploy.sh"
render "$template_root/deployment-checklist.md" "$target/DEPLOYMENT.md"
chmod 755 "$target/deploy/remote-deploy.sh"

gitignore="$target/.gitignore"
touch "$gitignore"
for ignored_path in '.env' '.image.env' '__pycache__/' '.pytest_cache/'; do
  if ! grep -Fxq "$ignored_path" "$gitignore"; then
    printf '%s\n' "$ignored_path" >>"$gitignore"
  fi
done

printf 'Created Python/FastAPI deployment starter for %s in %s\n' "$app_name" "$target"
printf 'Public URL: https://%s\n' "$domain"
printf 'Next: read %s/DEPLOYMENT.md and run the local checks listed there.\n' "$target"

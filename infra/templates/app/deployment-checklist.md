# REPLACE_APP deployment

Public URL: `https://REPLACE_DOMAIN`

## Local verification

```bash
cp .env.example .env
docker build -t REPLACE_APP:local .
docker run --rm -p REPLACE_PORT:REPLACE_PORT --env-file .env REPLACE_APP:local
curl --fail http://127.0.0.1:REPLACE_PORTREPLACE_HEALTH_PATH
```

## GitHub production environment

Create a protected GitHub environment named `production`, then add:

- `SERVER_HOST`: the VPS IP address.
- `SERVER_USER`: `deploy`.
- `SERVER_SSH_KEY`: the dedicated deployment private key.
- `SERVER_HOST_KEY`: the verified output of `ssh-keyscan -H SERVER_IP`.

Set the **repository** variable `DEPLOY_ENABLED` to `true` (Settings → Secrets
and variables → Actions → Variables, not an environment variable) only when
automatic deployments from `main` should be active. The deploy job's `if:` is
evaluated before the `production` environment is attached, so it cannot see
environment variables. Manual workflow runs remain available through GitHub
Actions.

The workflow deploys `ghcr.io/REPLACE_OWNER/REPLACE_IMAGE` to
`/opt/sayedstack/apps/REPLACE_APP`. The server-side `.env` owns runtime secrets;
the workflow owns only `.image.env`.

Every deployment is transactional. The remote deployment script saves the
previous Compose definition and image tag, waits for Docker health, then checks
`https://REPLACE_DOMAINREPLACE_HEALTH_PATH`. If either check fails, it restores
the previous definition and image automatically and leaves the GitHub workflow
failed for investigation.

## Before the first deployment

- Replace the starter API with the project's real behavior.
- Keep `REPLACE_HEALTH_PATH` fast and independent of external AI providers.
- From the `sayedstack-infra` repository, run
  `make provision-app APP=REPLACE_APP` to create the dedicated PostgreSQL
  database and managed `DATABASE_URL`.
- Add any remaining project runtime secrets to the server-side `.env`.
- Confirm the CPU limit `REPLACE_CPUS` and memory limit `REPLACE_MEMORY` are
  appropriate for the workload.
- Add tests and a repository verification workflow before enabling deployment.

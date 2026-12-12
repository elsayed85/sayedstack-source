# SayedStack Infrastructure

Reproducible infrastructure for `sayedstack.com` and its project subdomains.
The repository prepares one Ubuntu VPS, runs the shared data layer, and gives
each application a predictable Docker deployment path.

## What this repository owns

- Ubuntu baseline: updates, firewall, Fail2ban, automatic security updates, and swap.
- Docker Engine and the Docker Compose plugin from Docker's official repository.
- Traefik reverse proxy with a wildcard default TLS certificate through Cloudflare DNS.
- One PostgreSQL server with a separate database and user per project.
- One private Redis service for low-risk portfolio workloads.
- Grafana Alloy host metrics and logs shipped to an external Grafana Cloud stack.
- Nightly encrypted PostgreSQL backups to Cloudflare R2, with Telegram alerts
  for failed or missing backups and a one-command restore test.
- Shared Traefik gateway middlewares (rate limit, body limit, security headers)
  that apps reference by name.
- A ten-minute Contabo status feed monitor that forwards new incidents to Telegram.
- GitHub Actions validation and an explicit, manual production deployment.

It deliberately does **not** commit passwords, API tokens, private keys, or the
real server IP. Applications attach to shared Docker networks but keep their own
Compose files in their own repositories.

## Architecture

```text
Internet -> Cloudflare DNS -> Traefik :80/:443 -> project containers
                                      |-> PostgreSQL (private network)
                                      `-> Redis (private network)

GitHub -> CI validation -> manual deploy workflow -> SSH -> Ansible / Compose
```

## First deployment

1. Wait for Contabo to finish provisioning Ubuntu 24.04 and copy the public IP.
2. Add an SSH public key to `ansible/inventory/hosts.yml` (never a private key).
3. Copy the example configuration files:

   ```bash
   cp ansible/inventory/hosts.example.yml ansible/inventory/hosts.yml
   cp secrets/platform.env.example secrets/platform.env
   cp secrets/backup.env.example secrets/backup.env
   ```

4. Create a Cloudflare API token scoped only to `sayedstack.com` with
   DNS edit access, then initialize the local gitignored secret file:

   ```bash
   ./scripts/init-secrets.sh
   ```
5. Run the bootstrap locally. `make install-tools` builds `.venv` on
   Python 3.11 (through `uv` when installed), because ansible-core 2.15 does
   not run on newer Python:

   ```bash
   make install-tools
   make bootstrap
   # Change ansible_user from root to deploy, verify access, then:
   make harden
   make deploy
   make monitoring
   make backups   # after the R2 setup in docs/runbook.md
   ```

6. Create DNS records in Cloudflare:

   - `A  @  <SERVER_IP>` and `A  www  <SERVER_IP>`
   - one `A  <app>  <SERVER_IP>` per app (DNS only). There is no wildcard
     record, so unknown subdomains do not resolve
     ([ADR 0002](docs/decisions/0002-explicit-dns-and-wildcard-default-cert.md)).

7. Add GitHub repository secrets described in [docs/github-deploy.md](docs/github-deploy.md).

## Day-two commands

```bash
make doctor       # local pre-flight checks
make telegram-secrets # securely connect the monitoring alert channel
make grafana-secrets  # securely import the Grafana collector token
make deploy       # apply the platform Compose stack through Ansible
make monitoring   # apply the host monitoring role through Ansible
make backups      # apply the database backup role through Ansible
make backup-now   # run a database backup immediately
make restore-test DB=app_auth  # restore the newest backup into a scratch database
make test         # unit tests; make test-integration needs Docker, age and rclone
make status       # show containers on the server
make logs         # follow platform logs
```

Manage all application projects from the committed registry with:

```bash
./stackctl list
./stackctl status profile
./stackctl logs profile --follow
./stackctl restart profile
./stackctl open profile grafana
```

Create and fully configure a new application with `./stackctl create my-agent`.
See [docs/stackctl.md](docs/stackctl.md) for deployment, rollback, secrets,
archive and recoverable destroy behavior.

The monitoring role covers host health, managed Compose service state,
container CPU/memory usage, Docker logs, and provider status. Grafana Cloud
routes its warning and critical alerts to the configured Telegram channel.

Read [docs/deploy-an-app.md](docs/deploy-an-app.md) before deploying the first
project. Read [docs/secrets.md](docs/secrets.md) before adding credentials.
Operational recovery notes are in [docs/runbook.md](docs/runbook.md).

The lower-level generator remains available when only local files are needed:

```bash
make new-app APP=my-agent TARGET=/absolute/path/to/my-agent PORT=8000
```

The generator refuses to overwrite managed files and prints the next local and
GitHub setup steps when it finishes.

Provision that project's isolated PostgreSQL credentials and database with:

```bash
make provision-app APP=my-agent
```

The command is idempotent: it reuses the locally protected credential file,
updates only its managed `DATABASE_URL` block on the server, and preserves all
other application secrets.

## Application ownership

Every project owns its Dockerfile, production Compose file, CI checks, deployment
workflow, domain labels, health check, and resource limits. Start from
`templates/app/`; do not add project containers to the platform Compose file.
This prevents one app deployment from restarting PostgreSQL, Redis, Traefik, or
another project. Application secrets remain in a protected server-side `.env`;
deployments update only a separate `.image.env` containing the immutable image
tag.

## Why not install Coolify or Dokploy now?

Both are useful, and both can deploy Git-backed Compose applications. This repo
starts one level lower so the server remains understandable and reproducible
without a control-panel database. A panel can be added later as an optional
management layer; it should not become the only copy of the infrastructure.


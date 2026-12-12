# stackctl project control plane

`stackctl` is the single entry point for creating and operating applications on
the SayedStack VPS. Project manifests in `apps/*.json` are the committed source
of truth. Application repositories still own their Dockerfile, Compose file,
deployment workflow and source code.

Shared defaults such as the GitHub owner, base domain, Grafana dashboard and
starter resource budget live in `stackctl.json`, so changing the platform does
not require editing CLI code.

## Project lifecycle

```text
create -> provisioning -> prepared -> active -> archived
                                           \-> destroyed (recoverable archive)
```

Create a FastAPI project, provision its database, create its public GitHub
repository, configure its protected production environment and request its
first deployment:

```bash
./stackctl create research-agent
```

Defaults:

- Local checkout: `../research-agent`
- Repository: `elsayed85/research-agent`
- Domain: `research-agent.sayedstack.com` (add its `A` record in Cloudflare
  first; there is no wildcard record)
- Health check: `/health`
- Container budget: `512M` and `0.50` CPU
- Dedicated PostgreSQL database: enabled
- Deployment: GitHub Actions using an immutable GHCR image

`--redis` adds a server-side `REDIS_URL` using the shared private Redis service
and a project-specific `REDIS_KEY_PREFIX`; neither value is committed.

Use `--private`, `--no-database`, `--redis`, `--domain`, `--port`, `--memory`
or `--cpus` when a project needs different settings. `--local-only` generates
the checkout and registry entry without touching the server or GitHub.
`--no-github` still prepares the server but skips repository creation, while
`--no-deploy` configures GitHub without starting the application.

Promote a local-only or registered project later with:

```bash
./stackctl setup research-agent
```

Adopt an existing repository that already owns a production Compose file and
deployment workflow:

```bash
./stackctl register existing-agent \
  --repository elsayed85/existing-agent \
  --local-path ../existing-agent \
  --domain existing-agent.sayedstack.com \
  --service api \
  --port 8000
```

Preview any mutation without running it:

```bash
./stackctl --dry-run restart research-agent
```

## Daily commands

```bash
./stackctl list
./stackctl show research-agent
./stackctl status research-agent
./stackctl logs research-agent --follow
./stackctl deploy research-agent
./stackctl stop research-agent
./stackctl start research-agent
./stackctl restart research-agent
./stackctl doctor research-agent
./stackctl open research-agent grafana
./stackctl exec research-agent -- python -m app.jobs.reindex
```

`deploy` and `redeploy` request the repository's GitHub Actions workflow. A
failed deployment continues to roll back automatically. For a deliberate
rollback to the previous successfully deployed Compose definition and image:

```bash
./stackctl rollback research-agent
```

Manual rollback is transactional: the current revision is saved, the previous
revision is started, and the public health URL must pass. A failed rollback
restores the revision that was running before the command.

## Secrets

List names without printing values, or set one value through hidden prompts:

```bash
./stackctl secret list research-agent
./stackctl secret set research-agent OPENAI_API_KEY
```

Secret values travel over SSH standard input. They are not placed in command
arguments, project manifests, shell history or Git.

## Archive and destroy safety

Archive disables automatic GitHub deployments and stops the project while
retaining its containers, server directory, database, secrets and registry
entry. Starting an archived project enables deployments again:

```bash
./stackctl archive research-agent --confirm research-agent
./stackctl start research-agent
```

Destroy removes the project's containers and networks, then moves its complete
server directory into a timestamped `/opt/sayedstack/archive/` directory. The
database, GitHub repository and archived manifest remain intact. It never runs
`docker compose down --volumes` and does not purge databases:

```bash
./stackctl destroy research-agent --confirm research-agent
```

Restore the latest archived runtime, verify its public health endpoint and
re-enable deployments with:

```bash
./stackctl restore research-agent --confirm research-agent
```

Irrecoverable database and GitHub repository deletion are intentionally outside
`stackctl`. They should remain separate, explicit administrative procedures.

## Manifest ownership

Manifests record identity and operational metadata only. Never place secrets in
them. When a Compose service name, public domain or resource budget changes,
update both the application repository and its manifest in the same reviewed
change.

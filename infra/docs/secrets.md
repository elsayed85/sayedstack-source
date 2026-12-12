# Secrets model

Secrets are separated by owner and blast radius.

| Secret | Owner | Stored in Git? | Runtime destination |
| --- | --- | --- | --- |
| Server SSH deployment key | Each GitHub project environment | Never | GitHub runner only |
| Cloudflare DNS token | Infrastructure production environment | Never | `/opt/sayedstack/platform/.env` |
| PostgreSQL admin password | Infrastructure production environment | Never | `/opt/sayedstack/platform/.env` |
| Redis password | Infrastructure production environment | Never | `/opt/sayedstack/platform/.env` |
| Telegram monitoring bot token | Local monitoring secret file | Never | Monitoring services only |
| Grafana Cloud collector token | Local monitoring secret file | Never | `/etc/systemd/system/alloy.service.d/alloy.env` |
| Per-app PostgreSQL password | `secrets/apps/<app>.env` | Never | `/opt/sayedstack/apps/<app>/.env` managed block |
| R2 backup token (one bucket, object read/write) | `secrets/backup.env` | Never | `/etc/sayedstack-backup/backup.env` (root:sayedstack-backup, 0640) |
| Backup age public key | `secrets/backup.env` | Never (not secret, kept with its settings) | `/etc/sayedstack-backup/backup.env` |
| Backup age private key | Sayed's password manager only | Never | Nowhere; pasted over SSH stdin for a restore |
| Project API keys | That project's production environment | Never | `/opt/sayedstack/apps/<project>/.env` |
| Public configuration | Project repository | Yes | Container build or Compose file |

The backup private key never lives on the server, so a compromised server
cannot decrypt old backups. Losing the password-manager copy makes every backup
unreadable: keep it in the vault's emergency access as well. See
[runbook.md](runbook.md#database-backups).

Use a dedicated SSH deployment key rather than a personal login key. Protect
each GitHub `production` environment with manual approval while the platform is
new. Rotate a secret immediately if it appears in logs, shell history, a commit,
or an issue.

GitHub environment secrets are the pragmatic v1 choice for this single server.
Do not add Vault just to say that Vault is present: it consumes resources and
adds an unseal/recovery problem. Add an external secrets manager only when
multiple servers, multiple operators, audited access, or automated rotation make
the extra system worthwhile.

Initialize the Telegram monitoring destination after creating a bot and adding
it to the alert channel as an administrator:

```bash
make telegram-secrets
```

The command validates the token without printing it, discovers a channel or
group from a new message, creates `secrets/monitoring.env` with mode `600`, and
sends a single test notification. The file is covered by the repository's
`secrets/*.env` ignore rule.

After Grafana generates the official Alloy installer command and it is copied to
the clipboard, import only its collector token into the same ignored secret file:

```bash
make grafana-secrets
```

The monitoring Ansible role renders a root-only environment file on the server.
The checked-in Alloy configuration references that environment variable and
never embeds the token. It also installs a systemd timer that checks Contabo's
official status RSS feed every ten minutes and forwards only new entries to the
Telegram alert channel; the first run records the current entry without
replaying old incidents.


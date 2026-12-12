# GitHub deployment

Keep this repository public-safe. Configure these GitHub Actions secrets:

- `SERVER_HOST`: the Contabo public IP.
- `SERVER_USER`: `deploy`.
- `SERVER_SSH_KEY`: a dedicated private deployment key.
- `SERVER_HOST_KEY`: output of `ssh-keyscan -H <SERVER_IP>` after verifying the
  fingerprint through the Contabo console.
- `PLATFORM_ENV`: the complete contents of `secrets/platform.env`. GitHub sends
  it to Ansible only during a protected production deployment.
- `MONITORING_ENV`: the complete contents of `secrets/monitoring.env`.
- `BACKUP_ENV`: the complete contents of `secrets/backup.env` (R2 backup token,
  bucket and the age public key; never the private key). The deploy workflow
  applies the backups role last, so add this secret before the next platform
  deployment or that run fails after platform and monitoring are applied.

The production workflow is manual (`workflow_dispatch`) so a documentation
commit cannot unexpectedly restart infrastructure. CI still validates every
pull request.


# ADR 0008: Backups are encrypted to a public key; the private key stays off the server

Status: accepted (2026-12-05)

## Context
Project 0 adds encrypted nightly database backups to R2 (ADR 0007). The design said the decryption key lives on
the server and also in Sayed's password manager. A key on the server means anyone who compromises the VPS can read
every backup in the bucket, including data members deleted weeks ago.

## Decision
Encrypt backups with `age` to a public key (recipient). The server holds only the public key, which can encrypt
but not decrypt. The private key (identity) lives only in Sayed's password manager. For a restore test or a
recovery it is pasted into `make restore-test`, which passes it to the server over SSH standard input; it is never
written outside the restore tool's private temporary directory.

Keys are classic X25519 (`age-keygen -pq=false`): Ubuntu 24.04 ships age 1.1, which cannot encrypt to the
post-quantum keys that age 1.3+ generates by default.

## Alternatives considered
- **restic, borg or kopia.** They bring encryption, deduplication, retention and integrity checks. Their
  encryption uses a repository password, and the nightly job needs it on the server, so a compromised server
  could read every backup.
- **A ready-made `pg_dump`-to-S3 container image.** Least code, but such images typically encrypt with a
  passphrase or key kept on the server, and do not check a dump before uploading it, alert on a missing backup
  or test restores.
- **pgBackRest or WAL-G.** Physical backups with point-in-time recovery. They need WAL archiving set up in the
  PostgreSQL container and restore a whole cluster, not one app's database; ADR 0007 chose nightly logical dumps.

The chosen tool is a small standard-library Python program that joins `pg_dump`, `age` and `rclone`, and adds
the dump check, alerts and restore test. The cost is that we maintain it. If keeping the key off the server stops
mattering, restic is the replacement to consider.

## Consequences
- A compromised server cannot decrypt existing backups. It could still stop new ones, which the missing-backup
  alert reports.
- The server's R2 token can write, so a compromised server could delete or overwrite backups. R2 bucket lock
  rules on `daily/` and `weekly/`, with the same ages as the lifecycle rules, make R2 refuse that until the
  lifecycle rule removes the object (infra runbook, Database backups).
- Every restore needs the password-manager entry. Losing it makes all backups unreadable, so the vault's
  emergency access must cover it.
- Restore tests are run from the laptop (`make restore-test`), not unattended on the server.

## Revisit when
Restores need to run unattended (for example an automated monthly restore check), or a second operator needs
restore access.

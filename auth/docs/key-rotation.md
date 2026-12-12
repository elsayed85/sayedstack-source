# Key rotation

The service holds two kinds of secret key. Neither can be rotated by hand edits on a running container: both
are read once at startup, so every change below takes effect on the next deploy or restart.

| Key | Where | Used for |
| --- | --- | --- |
| Signing key (ES256, P-256) | `secrets/signing-key.pem`, path in `SIGNING_KEY_FILE` | Signs access tokens and service tokens; its public half is in `/jwks.json` |
| Refresh-token key | `REFRESH_TOKEN_KEY` in `.env` | HMAC key that derives each rotated refresh token from its parent |

## Signing key

Every token carries the signing key's `kid` (its RFC 7638 thumbprint). Verifiers pick the key by `kid` from
`/jwks.json`, which they may cache for 5 minutes (`Cache-Control: max-age=300`). Access tokens live 10 minutes.
A retired key therefore has to stay published for at least 15 minutes, or a token signed just before the
switch would fail at a verifier that still holds the old JWKS.

### Planned rotation (yearly, or when someone with access to the server leaves)

On the server, in `/opt/sayedstack/apps/auth`:

1. Generate the new key and move the current one aside:

   ```bash
   docker run --rm ghcr.io/elsayed85/sayedstack-auth:<tag> keygen > secrets/signing-key.next.pem
   mv secrets/signing-key.pem secrets/signing-key.previous.pem
   mv secrets/signing-key.next.pem secrets/signing-key.pem
   chown 65532:65532 secrets/*.pem && chmod 600 secrets/*.pem
   ```

2. Add `PREVIOUS_SIGNING_KEY_FILE=/run/secrets/auth/signing-key.previous.pem` to `.env` and restart:
   `docker compose --env-file .image.env up -d`. `/jwks.json` now lists both keys, and new tokens use the new
   `kid`.
3. Wait at least 15 minutes. A day is fine and costs nothing.
4. Remove `PREVIOUS_SIGNING_KEY_FILE` from `.env`, delete `secrets/signing-key.previous.pem`, and restart.

Refresh tokens are opaque and not signed, so sessions survive a signing-key rotation.

### Emergency rotation (key leaked)

Someone holding the key can mint access tokens for any user until verifiers stop trusting it. So skip the
overlap: replace `secrets/signing-key.pem` with a new key, do **not** set `PREVIOUS_SIGNING_KEY_FILE`, and
restart. Tokens signed with the old key stop verifying once each verifier's cached JWKS expires (at most 5
minutes). Users' apps get a 401, refresh (refresh tokens still work), and receive tokens with the new key.
Then find out how the key leaked.

## Refresh-token key

The database stores only SHA-256 hashes of refresh tokens. When a token is rotated, its successor is
`HMAC-SHA256(REFRESH_TOKEN_KEY, "rt/v1/successor\0" ‖ parent)`. That derivation lets a retry within the
30-second grace window get the same successor without the server keeping any plaintext token.

Rotating this key does not invalidate any existing refresh token, because tokens are checked by hash, not by
HMAC. The only effect is on a retry that lands inside the 30-second grace window across the restart. That
retry cannot recompute its successor, gets `invalid_grant`, and the app signs in again.

To rotate it: set a new value (`openssl rand -base64 32`) in `.env` and restart. Do it if the value leaks.
On its own, a leaked key is not enough to forge tokens: an attacker also needs a live refresh token, and that
token already grants access.

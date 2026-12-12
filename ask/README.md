# Ask

Ask Sayed (ADR 0010, 0019): public questions, private and work conversations, optionally about a blog post.
FastAPI + PostgreSQL. API under `https://api.sayedstack.com/ask/v1`, contract in `openapi.json`.

## Develop

```bash
make install && make db && make migrate && make run   # http://localhost:8001
make check                                            # lint, import contracts, mypy, tests
make openapi                                          # after API changes
```

## Deploy (once, on the VPS, via infra)

1. `stackctl register ask ...` and `make provision-app APP=ask` (database `app_ask`).
2. Secrets: `./stackctl secret set ask IP_HASH_KEY` (32+ random bytes), optionally `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.
3. Auth: `DELETION_HOOKS=ask=http://ask:8000/internal/v1/user-deletions`,
   `EXPORT_HOOKS=ask=http://ask:8000/internal/v1/users/{sub}/export`.
4. Push to `main`: `.github/workflows/deploy.yml` builds, migrates and rolls out.

Security notes: `docs/threat-model.md`.

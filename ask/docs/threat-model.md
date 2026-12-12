# Ask threat model (short)

- **Return keys**: `ask_rk_` + 256 random bits, shown once, stored as SHA-256 only, sent in `X-Ask-Key` (never in
  a URL query, never logged; the Ask site keeps it in the URL fragment). Wrong or malformed keys answer 404.
- **Ownership**: a thread the caller does not own answers 404, never 403. A bearer token that is sent must be
  valid; a broken token is never treated as anonymous.
- **IP addresses**: only HMAC-SHA256 with `IP_HASH_KEY`, from Traefik's `X-Real-Ip`; erased after 7 days.
- **Abuse**: honeypot field (fake success, nothing stored), 5 threads/hour, 20/day, 60 messages/day per IP hash,
  pending caps (3 per member, 5 per IP hash), streak of 5, spam deletes and blocks the IP hash for 7 days.
- **Contact details** (work block): visible to the asker and Sayed only; never in public output or Telegram;
  deleted with the thread, the member (Auth hook) or after 12 idle months for anonymous conversations.
- **Telegram**: pings carry a kind, a count and a dashboard link, never text anyone wrote. httpx request logs
  are off because the bot token is in the URL.
- **Markdown** is stored as source; frontends render it without raw HTML.
- **CORS**: ask.sayedstack.com, dashboard.sayedstack.com, sayedstack.com.
- **Internal routes** (`/internal/v1`) are not routed by Traefik; they need an internal-audience token from Auth
  (`users:delete` / `users:export`).

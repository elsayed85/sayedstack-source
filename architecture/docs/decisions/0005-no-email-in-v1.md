# ADR 0005: No email in v1

Status: accepted (2026-12-05)

## Context
No email provider is set up. Email needs a provider, DNS records (SPF, DKIM, DMARC) and deliverability work.

## Decision
Nothing in v1 sends email. Sign-in is GitHub-only. Members learn about answers through an in-site indicator.
Distribution relies on LinkedIn and the existing RSS feeds.

## Revisit when
The first feature that needs email is prioritised (newsletter, answer notifications). Then: choose a provider,
add DNS records, add a Notifications service fed by an outbox + Redis Streams (`system-design.md` §14).

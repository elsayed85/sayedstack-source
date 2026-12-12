# Projects

v1 is built as seven separate projects, each in its own conversation, in this order. Each brief is
self-contained: it says what to read, what to build, what not to build, and when it is done.

| # | Brief | Repo | Depends on | Time box |
|---|---|---|---|---|
| 0 | [Backups and gateway middlewares](00-infra-backups-gateway.md) | `infra` | none | 2 days |
| 1 | [Auth service](01-auth.md) | `auth` (new) | 0 | 1 week |
| 2 | [Content service](02-content.md) | `content` (new) | 1 | 1.5 weeks |
| 3 | [Ask service](03-ask-service.md) (and its dashboard module) | `ask` (new) | 1, 4 | 2 weeks |
| 4 | [Dashboard](04-dashboard.md) (shell and content) | `dashboard` (new) | 1, 2 | 1 week |
| 5 | [Site integration](05-site.md) | `profile` | 2 | 1 week |
| 6 | [Ask site](06-ask-site.md) | `ask-web` (new) | 1, 3 | 1 week |

Ask became its own service and site on 2026-12-06 (ADR 0010). The dashboard is built content-first, before Ask,
and the Ask project adds its inbox to it as a module (ADR 0016).

## How to start a project conversation

Open a new conversation in `~/sayedstack` and paste:

> Build project N. Read `architecture/projects/NN-<name>.md` and everything it lists under "Read first".
> Write the implementation plan first, then build it test-first. Don't push to main until I ask.

## Rules for every project

- The brief and `docs/system-design.md` are the contract. If the build needs to change the contract, stop and
  update the design (and an ADR) first, in this repo.
- Respect the time box. If it runs over, cut scope from the brief's "could cut" list; don't move the date.
- Finish with: tests passing in CI, deployed through `stackctl`, health check monitored, README with run/test/
  deploy instructions, `docs/threat-model.md` (services), and a short "what I learned" note to turn into a post.

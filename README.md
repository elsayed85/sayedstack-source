# SayedStack — source for review

SayedStack is Elsayed Abdulrahman's personal publishing and communication platform. The [live website](https://sayedstack.com/) connects a Go identity service, Python APIs, a React admin console, Astro frontends and a Docker-based deployment stack. The services were developed in separate private repositories; this repository is a curated snapshot so recruiters and other readers can inspect the implementation together.

[Read the current AI/backend CV](CV.md) · [Open the live website](https://sayedstack.com/)

I used Claude and Codex as coding agents to speed up implementation. I made the product, architecture, service-boundary, security, acceptance-criteria, review and integration decisions. The implementation components include READMEs and automated tests.

| Component | Source | Public endpoint |
| --- | --- | --- |
| Auth — OAuth 2.1/PKCE identity service in Go | [auth](https://github.com/elsayed85/sayedstack-source/tree/main/auth) | [Authorization metadata](https://auth.sayedstack.com/.well-known/oauth-authorization-server) |
| Content — publishing API in Python/FastAPI | [content](https://github.com/elsayed85/sayedstack-source/tree/main/content) | [Health](https://api.sayedstack.com/ops/content/health) |
| Ask — questions and conversations API in Python/FastAPI | [ask](https://github.com/elsayed85/sayedstack-source/tree/main/ask) | [Health](https://api.sayedstack.com/ops/ask/health) |
| Dashboard — React publishing and inbox console | [dashboard](https://github.com/elsayed85/sayedstack-source/tree/main/dashboard) | [Dashboard](https://dashboard.sayedstack.com/) (sign-in required) |
| Ask Web — Astro conversation frontend | [ask-web](https://github.com/elsayed85/sayedstack-source/tree/main/ask-web) | [Ask Sayed](https://ask.sayedstack.com/) |
| Profile — Astro portfolio and API-backed blog | [profile](https://github.com/elsayed85/sayedstack-source/tree/main/profile) | [sayedstack.com](https://sayedstack.com/) |
| Infra — deployment, monitoring and backup tooling | [infra](https://github.com/elsayed85/sayedstack-source/tree/main/infra) | No public control panel |
| Architecture — system design and decisions | [architecture](https://github.com/elsayed85/sayedstack-source/tree/main/architecture) | Documentation in this repository |

The snapshot omits private Git history, deployment logs, local configuration, old résumé files and design drafts. The source reflects a particular revision of the private component repositories; see each component's README for its setup and test commands. This repo does not accept deployment secrets.

## Rights

**Source available for review; all rights reserved.** This is not an open-source release and does not grant permission to use, modify, redistribute or deploy the code. GitHub's Terms of Service still allow viewing and forking through GitHub. See [LICENSE](LICENSE). Bundled third-party assets and dependencies retain their own licenses.


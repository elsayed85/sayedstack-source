# Sign-in, refresh and logout

## First sign-in

The app is a public client (`web` on sayedstack.com here). "Auth" is `auth.sayedstack.com`. GitHub is the
identity provider; another provider follows the same path with its own ID in `/login/{provider}` and
`/callback/{provider}`.

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant App as App (sayedstack.com)
    participant A as Auth
    participant GH as GitHub
    participant DB as PostgreSQL

    App->>App: verifier = random, challenge = S256(verifier), state = random
    App->>B: redirect to Auth /authorize
    B->>A: GET /authorize?client_id=web&redirect_uri&code_challenge&state&scope&resource
    A->>A: client known? redirect_uri exact match? PKCE S256?
    Note over A: bad client or redirect_uri: error page, never a redirect
    A->>DB: no session cookie: store pending request (10 min)
    A-->>B: sign-in page (one button per provider)
    B->>A: GET /login/github?request=ID
    A->>DB: attach provider, hash(login state), provider PKCE verifier
    A-->>B: Set-Cookie __Host-auth_login_<hash>=state, redirect to GitHub
    B->>GH: authorize (state, S256 challenge)
    GH-->>B: redirect to /callback/github?code&state
    B->>A: GET /callback/github?code&state (+ binding cookie)
    A->>DB: consume pending request by hash(state), single use
    A->>A: cookie state == state (constant time)
    A->>GH: exchange code + verifier, GET /user
    A->>DB: upsert user by (github, subject), create Auth session, create code (60 s, hashed)
    A-->>B: Set-Cookie __Host-auth_session, redirect to redirect_uri?code&state&iss
    B->>App: GET /auth/callback?code&state&iss
    App->>App: check state and iss
    App->>A: POST /token (fetch, credentials: include, Origin: https://sayedstack.com) grant_type=authorization_code, code, code_verifier
    A->>DB: lock session, lock code, check PKCE, client, redirect_uri, expiry; create family and refresh token
    A-->>App: access_token (ES256 JWT, 10 min) + Set-Cookie __Host-rt_web (HttpOnly)
```

## Second app, same browser

The Auth session cookie skips the provider round trip. First-party clients have no consent screen.

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Auth
    B->>A: GET /authorize?client_id=dashboard&... (+ __Host-auth_session)
    A->>A: session live: issue code for the dashboard
    A-->>B: redirect to https://dashboard.sayedstack.com/auth/callback?code&state&iss
```

## Refresh (each page load, or before the access token expires)

```mermaid
sequenceDiagram
    participant App
    participant A as Auth
    participant DB as PostgreSQL
    App->>A: POST /token grant_type=refresh_token&client_id=web (+ __Host-rt_web, Origin)
    A->>DB: lock token and family
    alt live token
        A->>DB: store successor = HMAC(key, token), mark token rotated
        A-->>App: new access token + Set-Cookie with the successor
    else rotated less than 30 s ago (another tab won the race)
        A->>A: follow the chain to the newest token that hasn't been rotated
        A-->>App: same token the winner got
    else rotated more than 30 s ago (reuse)
        A->>DB: revoke the whole family
        A-->>App: 400 invalid_grant, cookie cleared
    else expired or revoked
        A-->>App: 400 invalid_grant, cookie cleared
    end
```

## Logout

```mermaid
sequenceDiagram
    participant App
    participant A as Auth
    participant DB as PostgreSQL
    App->>A: POST /logout (+ session and rt_* cookies, Origin of any registered client)
    A->>DB: lock session, revoke its families, delete it
    A->>DB: revoke every family behind the rt_* cookies sent
    A-->>App: 204, all Auth cookies cleared
```

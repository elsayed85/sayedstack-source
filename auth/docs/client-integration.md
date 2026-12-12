# Integrating an app with Auth

Two kinds of integration:
- **Clients**: browser apps that sign people in, such as the site and the dashboard.
- **Resource servers**: APIs that accept Auth's access tokens, such as Content.

Discovery: `https://auth.sayedstack.com/.well-known/oauth-authorization-server`.

## Register a client

Clients are listed in `config/clients.production.json` (and `clients.development.json` for local work).
Changing them means a pull request to this repo and a deploy.

```json
{
  "id": "web",
  "name": "sayedstack.com",
  "first_party": true,
  "redirect_uris": ["https://sayedstack.com/auth/callback"],
  "allowed_origins": ["https://sayedstack.com"],
  "scopes": ["account", "questions:write", "votes:write"]
}
```

- **`redirect_uris`**: compared byte for byte. No wildcards, and no trailing-slash or port variants.
  `https` only, except loopback in development.
- **`allowed_origins`**: makes the client a browser client. Its refresh token then lives in an HttpOnly
  cookie, `__Host-rt_<id>`, and `/token`, `/revoke` and `/logout` require one of these values in `Origin`.
- **`scopes`**: the most this client can receive. A token gets requested ∩ client ∩ role scopes.
  `content:admin` and `ask:admin` belong only on the dashboard. Internal scopes (`users:*`) are refused here.
- **`first_party`**: the client gets `aud = [api, auth]` and no consent screen. Third-party clients are not
  supported in v1.

## Sign in (browser client)

1. Create a PKCE verifier (32 random bytes, base64url), its S256 challenge, and a random `state`. Keep the
   verifier and state in `sessionStorage`.
2. Navigate to:

   ```text
   https://auth.sayedstack.com/authorize?response_type=code&client_id=web
     &redirect_uri=https%3A%2F%2Fsayedstack.com%2Fauth%2Fcallback
     &code_challenge=<S256>&code_challenge_method=S256&state=<state>
     &scope=account%20votes%3Awrite&resource=https%3A%2F%2Fapi.sayedstack.com
   ```

   `scope` and `resource` are optional. Without `scope`, the client's full list is used.
3. On `/auth/callback`:
   - Check that `state` matches.
   - Check that `iss` equals `https://auth.sayedstack.com` (RFC 9207).
   - If `error` is present (for example `access_denied`), show it and stop.
4. Exchange the code:

   ```js
   const res = await fetch("https://auth.sayedstack.com/token", {
     method: "POST",
     credentials: "include", // receives the refresh cookie
     headers: { "Content-Type": "application/x-www-form-urlencoded" },
     body: new URLSearchParams({
       grant_type: "authorization_code", client_id: "web",
       code, redirect_uri: "https://sayedstack.com/auth/callback", code_verifier: verifier,
     }),
   });
   const { access_token, expires_in, scope } = await res.json();
   ```

5. Keep `access_token` in memory only, never in `localStorage`.

## Stay signed in

On each page load, or shortly before `expires_in` runs out:

```js
await navigator.locks.request("auth-refresh", async () => {
  const res = await fetch("https://auth.sayedstack.com/token", {
    method: "POST", credentials: "include",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", client_id: "web" }),
  });
  // 200: new access token (the cookie was rotated). 400 invalid_grant: signed out, show "Sign in".
});
```

- The Web Lock serialises refreshes across tabs.
- If two requests still race, Auth's 30-second grace window gives both the same new token.

## Sign out

```js
await fetch("https://auth.sayedstack.com/logout", { method: "POST", credentials: "include" });
```

This ends the Auth session and revokes every refresh token this browser holds, for all clients, then clears
the cookies. To sign out of one app only, call `POST /revoke` with `client_id`; the cookie is used.

## Account endpoints

All three need `Authorization: Bearer <access token>` with the `account` scope and Auth's audience. First-party
tokens have it.

| Endpoint | Result |
| --- | --- |
| `GET /v1/me` | `{id, role, login, name, picture, identities: [{provider, subject, login, name, picture}], created_at}` |
| `GET /v1/me/export` | JSON download: the account, live sign-ins, and each registered service's export |
| `DELETE /v1/me` | 204. Deletes the user, revokes everything, clears cookies, and notifies every deletion hook |

Errors are `application/problem+json`. A deleted user's still-valid token gets `401` with type `account-deleted`.

## Verify tokens (resource server)

- Fetch `https://auth.sayedstack.com/jwks.json` and cache it for up to 5 minutes.
- Refetch on an unknown `kid`, at most once per minute.
- Accept a token only if all of these hold:
  - the header has `alg` `ES256`, `typ` `at+jwt`, and a `kid` found in the JWKS;
  - the signature is valid;
  - `iss` equals `https://auth.sayedstack.com`;
  - `aud` contains *your* audience (for example `https://api.sayedstack.com`);
  - `exp` is in the future. Allow a few seconds of clock skew.
- Then authorize:
  - by scope for actions (`questions:write` to ask);
  - by `sub` (a UUID) for ownership. Never use `login` or `name` as a key: they change when the user renames
    their account.

Claims: `iss sub aud client_id scope role name login picture iat exp jti`. `role` is informational; check scopes.

## Internal hooks (services Auth calls)

Auth calls these with a 60-second service token: `sub` `service:auth`, `aud`
`https://api.sayedstack.com/internal`, scope `users:delete` or `users:export`. Register them through Auth's
`DELETION_HOOKS` and `EXPORT_HOOKS`. Verify the token as above, with the internal audience.

- **Deletion**: `POST <url>` with `{"sub": "<user id>"}`. Answer 2xx once the user's data is gone. Answer 2xx
  again if called twice. Auth retries failures with backoff, starting at 1 minute and capped at 6 hours.
- **Export**: `GET <url with {sub} replaced>`. Answer with a JSON document. If one hook fails, the user's export
  fails with 503.

Keep these routes off Traefik. They are reachable only on the Docker network.

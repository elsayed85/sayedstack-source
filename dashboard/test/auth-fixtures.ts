import type { Config } from '@/shell/config';

export const config: Config = {
  apiBase: 'https://api.test',
  authIssuer: 'https://auth.test',
  siteUrl: 'https://site.test',
  clientId: 'dashboard',
  redirectUri: 'https://dash.test/auth/callback',
};

const b64url = (value: object) =>
  btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

export const jwt = (claims: object) => `${b64url({ alg: 'ES256', typ: 'at+jwt' })}.${b64url(claims)}.sig`;

export const ADMIN = { sub: 'u1', name: 'Sayed', login: 'elsayed85', picture: null };

export function tokenResponse(scope = 'content:admin', expiresIn = 600, claims: object = ADMIN) {
  return new Response(
    JSON.stringify({ access_token: jwt(claims), token_type: 'Bearer', expires_in: expiresIn, scope }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

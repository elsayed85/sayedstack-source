/** Build-time configuration (Vite `VITE_*` variables), validated before anything renders. */
export type Config = {
  apiBase: string;
  authIssuer: string;
  siteUrl: string;
  clientId: 'dashboard';
  redirectUri: string;
};

const VARS = { apiBase: 'VITE_API_BASE', authIssuer: 'VITE_AUTH_ISSUER', siteUrl: 'VITE_SITE_URL' } as const;

function origin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? value.replace(/\/+$/, '') : null;
  } catch {
    return null;
  }
}

export function readConfig(env: Record<string, string | undefined>, pageOrigin: string): Config {
  const problems: string[] = [];
  const read = (name: string) => {
    const value = origin(env[name]);
    if (value === null) problems.push(`${name} must be an http(s) URL (got ${env[name] ?? 'nothing'})`);
    return value ?? '';
  };
  const apiBase = read(VARS.apiBase);
  const authIssuer = read(VARS.authIssuer);
  const siteUrl = read(VARS.siteUrl);
  if (problems.length) throw new Error(`Invalid configuration:\n${problems.join('\n')}`);
  return { apiBase, authIssuer, siteUrl, clientId: 'dashboard', redirectUri: `${pageOrigin}/auth/callback` };
}

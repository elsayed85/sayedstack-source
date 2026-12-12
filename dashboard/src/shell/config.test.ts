import { describe, expect, it } from 'vitest';
import { readConfig } from './config';

const env = {
  VITE_API_BASE: 'https://api.sayedstack.com',
  VITE_AUTH_ISSUER: 'https://auth.sayedstack.com',
  VITE_SITE_URL: 'https://sayedstack.com',
};

describe('readConfig', () => {
  it('reads the three origins and derives the redirect URI from the page origin', () => {
    expect(readConfig(env, 'https://dashboard.sayedstack.com')).toEqual({
      apiBase: 'https://api.sayedstack.com',
      authIssuer: 'https://auth.sayedstack.com',
      siteUrl: 'https://sayedstack.com',
      clientId: 'dashboard',
      redirectUri: 'https://dashboard.sayedstack.com/auth/callback',
    });
  });

  it('drops trailing slashes', () => {
    const config = readConfig({ ...env, VITE_API_BASE: 'http://localhost:8000/' }, 'http://localhost:5173');
    expect(config.apiBase).toBe('http://localhost:8000');
  });

  it('lists every missing or invalid variable at once', () => {
    expect(() => readConfig({ VITE_SITE_URL: 'not a url' }, 'http://localhost:5173')).toThrow(
      /VITE_API_BASE.*VITE_AUTH_ISSUER.*VITE_SITE_URL/s,
    );
  });
});

import { defineMiddleware } from 'astro:middleware';
import { randomBytes } from 'node:crypto';
import { publicConfig } from './lib/config';
export const onRequest = defineMiddleware(async (context, next) => {
  context.locals.nonce = randomBytes(18).toString('base64');
  const response = await next();
  const nonce = context.locals.nonce;
  const connects = [
    ...new Set([
      'https://api.sayedstack.com',
      'https://auth.sayedstack.com',
      new URL(publicConfig.apiUrl).origin,
      new URL(publicConfig.authIssuer).origin,
    ]),
  ].join(' ');
  response.headers.set(
    'Content-Security-Policy',
    `default-src 'self'; script-src 'self' 'nonce-${nonce}'; style-src 'self'; img-src 'self' https://avatars.githubusercontent.com data:; font-src 'self'; connect-src 'self' ${connects}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
  );
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=()',
  );
  response.headers.set('Cache-Control', 'no-store');
  return response;
});

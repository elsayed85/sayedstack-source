export const publicConfig = {
  apiUrl: import.meta.env.PUBLIC_ASK_API_URL || 'https://api.sayedstack.com/ask/v1',
  authIssuer: import.meta.env.PUBLIC_AUTH_ISSUER || 'https://auth.sayedstack.com',
  siteUrl: import.meta.env.PUBLIC_SITE_URL || 'https://ask.sayedstack.com',
};
export const uuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const pageUrl = (path: string) => new URL(path, publicConfig.siteUrl).href;

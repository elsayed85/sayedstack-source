/** Where to load an image from in the dashboard: paths on the site (posts migrated from git) live on the site. */
export function displayImageUrl(url: string, siteUrl: string): string {
  if (url.startsWith('/') && !url.startsWith('//')) return siteUrl.replace(/\/+$/, '') + url;
  return url;
}

import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
export default defineConfig({
  site: 'https://ask.sayedstack.com',
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  security: { checkOrigin: true },
  trailingSlash: 'ignore',
});

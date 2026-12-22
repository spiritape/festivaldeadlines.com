import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://festivaldeadlines.com',
  trailingSlash: 'always',
  integrations: [react(), sitemap()],
});

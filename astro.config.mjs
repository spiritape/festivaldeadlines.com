import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://festivaldeadlines.com',
  trailingSlash: 'always',
  // Not the default _astro: some browsers hold year-long "not found" answers for files there.
  build: { assets: 'files' },
  integrations: [react(), sitemap()],
});

import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const STATIC_ROOT_FILES = [
  'robots.txt',
  'sitemap.xml',
  'googleffac2bdb4e93320a.html',
  'favicon.svg',
  'og-image.png',
  'manifest.webmanifest',
  '.nojekyll'
];

const DEFAULT_SITE_URL = 'https://snow-craft.web.app/';

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [
    {
      name: 'copy-static-seo-files',
      closeBundle() {
        const outDir = path.resolve(__dirname, 'dist');
        const rawSiteUrl = (process.env.SITE_URL || DEFAULT_SITE_URL).trim();
        const siteUrl = rawSiteUrl.endsWith('/') ? rawSiteUrl : `${rawSiteUrl}/`;

        for (const file of STATIC_ROOT_FILES) {
          const src = path.resolve(__dirname, file);
          if (!fs.existsSync(src)) continue;

          const dest = path.join(outDir, file);
          if ((file === 'sitemap.xml' || file === 'robots.txt') && siteUrl !== DEFAULT_SITE_URL) {
            const content = fs.readFileSync(src, 'utf8').split(DEFAULT_SITE_URL).join(siteUrl);
            fs.writeFileSync(dest, content, 'utf8');
          } else {
            fs.copyFileSync(src, dest);
          }
        }
      }
    }
  ],
  server: {
    port: 5173,
    host: true
  }
});

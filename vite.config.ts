import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

const STATIC_ROOT_FILES = [
  'robots.txt',
  'sitemap.xml',
  'googleffac2bdb4e93320a.html'
];

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [
    {
      name: 'copy-static-seo-files',
      closeBundle() {
        const outDir = path.resolve(__dirname, 'dist');
        for (const file of STATIC_ROOT_FILES) {
          const src = path.resolve(__dirname, file);
          if (fs.existsSync(src)) {
            fs.copyFileSync(src, path.join(outDir, file));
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

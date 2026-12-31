// Dev server for the browser build: `npm run dev` serves app/ to the whole
// network (host: true), so it can be opened on a phone on the same Wi-Fi.
// The Tauri app embeds app/ directly and doesn't need Vite.
//
// It also serves the gitignored packs/ folder (at the repo root, outside app/
// so Tauri never bundles it) at /packs/: put an unzipped pet pack in
// packs/current/ to try the pet in the browser, as in Togami.
import { defineConfig } from 'vite';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';

const PACKS = resolve('packs');
const TYPES = {
  '.json': 'application/json',
  '.css': 'text/css',
  '.html': 'text/html',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

function packs() {
  return {
    name: 'akechi-packs',
    configureServer(server) {
      server.middlewares.use('/packs', (req, res) => {
        let path;
        try {
          path = join(PACKS, decodeURIComponent((req.url || '/').split('?')[0]));
        } catch {
          path = '';
        }
        const isFile = (() => {
          try {
            return path.startsWith(PACKS + sep) && statSync(path).isFile();
          } catch {
            return false;
          }
        })();
        if (!isFile) {
          res.statusCode = 404;
          return res.end('Not found');
        }
        res.setHeader('Content-Type', TYPES[extname(path).toLowerCase()] || 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-store');
        createReadStream(path).pipe(res);
      });
    },
  };
}

export default defineConfig({
  root: 'app',
  plugins: [packs()],
  server: { host: true, port: 5173, strictPort: false },
  preview: { host: true },
  build: { outDir: '../dist', emptyOutDir: true },
});

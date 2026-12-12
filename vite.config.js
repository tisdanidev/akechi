// Dev server for the browser build: `npm run dev` serves app/ to the whole
// network (host: true), so it can be opened on a phone on the same Wi-Fi.
// The Tauri app embeds app/ directly and doesn't need Vite.
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'app',
  server: { host: true, port: 5173, strictPort: false },
  preview: { host: true },
  build: { outDir: '../dist', emptyOutDir: true },
});

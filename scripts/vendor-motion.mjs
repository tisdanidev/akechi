// Bundles the parts of Motion (motion.dev, Framer Motion's vanilla build) that
// Akechi uses into one ES module, app/vendor/motion.js. Tauri embeds app/ as it
// is, so the app can't import bare npm names; this file is committed instead.
// Re-run after changing the `motion` version or the export list:
//   npm run vendor:motion

import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const version = JSON.parse(readFileSync('node_modules/motion/package.json', 'utf8')).version;
const exports = ['animate', 'motionValue', 'spring'];

mkdirSync('app/vendor', { recursive: true });
await build({
  stdin: { contents: `export { ${exports.join(', ')} } from 'motion';`, resolveDir: process.cwd(), loader: 'js' },
  bundle: true,
  format: 'esm',
  minify: true,
  target: ['es2020'],
  legalComments: 'none',
  banner: { js: `/* motion ${version} (MIT, Motion Division Ltd.): ${exports.join(', ')}. Built by scripts/vendor-motion.mjs; don't edit. */` },
  outfile: 'app/vendor/motion.js',
});
writeFileSync('app/vendor/motion.LICENSE.md', readFileSync('node_modules/motion/LICENSE.md'));
console.log(`app/vendor/motion.js: motion ${version}`);

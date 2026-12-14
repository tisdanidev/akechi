// Prints latest.json for a release built on this PC (the Release workflow's
// tauri-action writes it in CI): what installed Windows copies of Akechi read
// once each time they start (tauri-plugin-updater).
//   node scripts/latest-json.mjs <version> <setup.exe file name> <setup.exe.sig path> > latest.json

import { readFileSync } from 'node:fs';

const [version, exe, sigPath] = process.argv.slice(2);
if (!version || !exe || !sigPath) {
  console.error('usage: node scripts/latest-json.mjs <version> <setup.exe file name> <setup.exe.sig path>');
  process.exit(1);
}
const windows = {
  signature: readFileSync(sigPath, 'utf8').trim(),
  url: `https://github.com/tisdanidev/akechi/releases/download/v${version}/${encodeURIComponent(exe)}`,
};
const out = {
  version,
  notes: `Akechi ${version}`,
  pub_date: new Date().toISOString(),
  platforms: { 'windows-x86_64': windows, 'windows-x86_64-nsis': windows },
};
console.log(JSON.stringify(out, null, 2));

// Prints latest-android.json for a release: what installed Android copies of
// Akechi read once each time they start (src-tauri/src/system.rs).
//   node scripts/latest-android.mjs <version> <apk file name> > latest-android.json

const [version, apk] = process.argv.slice(2);
if (!version || !apk) {
  console.error('usage: node scripts/latest-android.mjs <version> <apk file name>');
  process.exit(1);
}
const out = {
  version,
  notes: `Akechi ${version}`,
  pub_date: new Date().toISOString(),
  url: `https://github.com/tisdanidev/akechi/releases/download/v${version}/${apk}`,
};
console.log(JSON.stringify(out, null, 2));

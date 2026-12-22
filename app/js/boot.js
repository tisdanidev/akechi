// Runs in <head> before the first paint, so the saved design and theme show at
// once instead of flashing another look (main.js applies them properly later).
// Simple is the default; only a saved choice of Persona ("p3") turns it off.
document.documentElement.dataset.design = 'simple';
try {
  const d = localStorage.getItem('akechi.design');
  const t = localStorage.getItem('akechi.theme');
  if (d === 'p3') document.documentElement.dataset.design = d;
  if (t === 'sees' || t === 'portable' || t === 'darkhour') document.documentElement.dataset.p3Theme = t;
} catch {
  /* storage unavailable: defaults */
}

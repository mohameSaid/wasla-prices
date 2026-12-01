// Copy the web app (../invoice.html + images/ + vendor/) into desktop/app — the app is always built from the current files
const fs = require('fs');
const path = require('path');

const src = path.resolve(__dirname, '..', '..');
const out = path.resolve(__dirname, '..', 'app');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.copyFileSync(path.join(src, 'invoice.html'), path.join(out, 'invoice.html'));
for (const dir of ['images', 'vendor']) {
  if (fs.existsSync(path.join(src, dir))) fs.cpSync(path.join(src, dir), path.join(out, dir), { recursive: true });
  else console.warn(`warning: ${dir}/ not found next to invoice.html`);
}
console.log('app synced from', src);

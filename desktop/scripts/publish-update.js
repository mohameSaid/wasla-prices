// Publish an app update for the «⬆️ تحديث البرنامج» button (Wasla 1.3.0 and later).
// Writes ../publish/app/ : the app files (invoice.html, images/, vendor/) + update.json + update.json.sig.
// Upload the publish folder to GitHub afterwards (upload-to-github.cmd).
//
//   node scripts/publish-update.js [--notes "ما الجديد"] [--version 1.3.1] [--min-shell 1.3.0]
//                                  [--src DIR] [--out DIR] [--no-sync] [--print-key]
//
// The update is signed with the private key in %USERPROFILE%\.wasla\update-signing-key.pem (made on first use).
// Its public half is built into desktop/main.js (UPDATE_PUBLIC_KEY): shops only accept updates signed with this key.
// Keep a backup of that file — without it, updates need a new setup with a new key.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Oldest setup (shell) that can run the published page. Raise it only when invoice.html needs something new from
// desktop/main.js or preload.js — older setups then show «يحتاج نسخة تثبيت جديدة» instead of updating.
const MIN_SHELL = '1.3.0';

const DESK = path.resolve(__dirname, '..');
const ROOT = path.resolve(DESK, '..');
const KEY_FILE = process.env.WASLA_SIGNING_KEY || path.join(os.homedir(), '.wasla', 'update-signing-key.pem');
const VERSION_RE = /const APP_VERSION = '(\d+(?:\.\d+){1,3})';/;

const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : undefined; };
const flag = name => args.includes('--' + name);

const cmpVer = (a, b) => {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return Math.sign(d); }
  return 0;
};
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');

function signingKey() {
  if (!fs.existsSync(KEY_FILE)) {
    const { privateKey } = crypto.generateKeyPairSync('ed25519');
    fs.mkdirSync(path.dirname(KEY_FILE), { recursive: true });
    fs.writeFileSync(KEY_FILE, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    console.log(`New signing key created: ${KEY_FILE}\n  >>> Keep a backup copy of this file (USB / Google Drive). <<<`);
  }
  const key = crypto.createPrivateKey(fs.readFileSync(KEY_FILE));
  const publicPem = crypto.createPublicKey(key).export({ type: 'spki', format: 'pem' });
  return { key, publicPem };
}

function listFiles(dir, base = dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(p, base));
    else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out.sort();
}

(function main() {
  const { key, publicPem } = signingKey();
  if (flag('print-key')) { console.log(publicPem); return; }

  // The key on this PC must be the one built into the app, or shops would reject the update
  const builtIn = (fs.readFileSync(path.join(DESK, 'main.js'), 'utf8').match(/-----BEGIN PUBLIC KEY-----[\s\S]*?-----END PUBLIC KEY-----/) || [''])[0];
  if (builtIn.replace(/\s/g, '') !== publicPem.trim().replace(/\s/g, '')) {
    throw new Error(`The signing key on this PC (${KEY_FILE}) is not the one built into desktop/main.js — shops would reject this update.`);
  }

  const src = path.resolve(opt('src') || path.join(DESK, 'app'));
  const out = path.resolve(opt('out') || path.join(ROOT, 'publish', 'app'));
  if (!opt('src') && !flag('no-sync')) require('./sync-app.js'); // desktop/app = current invoice.html + images + vendor

  const prev = (() => { try { return JSON.parse(fs.readFileSync(path.join(out, 'update.json'), 'utf8')); } catch (e) { return null; } })();
  const html = path.join(src, 'invoice.html');
  let page = fs.readFileSync(html, 'utf8');
  const m = page.match(VERSION_RE);
  if (!m) throw new Error(`${html} has no "const APP_VERSION = 'x.y.z';" line`);
  let version = opt('version') || m[1];

  const describe = () => listFiles(src).map(p => { const b = fs.readFileSync(path.join(src, p)); return { path: p, size: b.length, sha256: sha256(b) }; });
  let files = describe();
  const changed = prev ? files.filter(f => !(prev.files || []).some(o => o.path === f.path && o.sha256 === f.sha256)) : files;
  const removed = prev ? (prev.files || []).filter(o => !files.some(f => f.path === o.path)) : [];
  if (prev && !opt('version') && !changed.length && !removed.length) { console.log(`Nothing changed since version ${prev.version} — nothing to publish.`); return; }

  // Same or lower version than the last published one → raise the last number (1.3.0 → 1.3.1) in invoice.html
  if (prev && cmpVer(version, prev.version) <= 0) {
    if (opt('version')) throw new Error(`--version ${version} must be higher than the published ${prev.version}`);
    const p = prev.version.split('.').map(Number); p[p.length - 1]++;
    version = p.join('.');
    page = page.replace(VERSION_RE, `const APP_VERSION = '${version}';`);
    fs.writeFileSync(html, page);
    if (!opt('src')) { // keep the source invoice.html in step, so the next setup is built with this version
      const rootHtml = path.join(ROOT, 'invoice.html');
      fs.writeFileSync(rootHtml, fs.readFileSync(rootHtml, 'utf8').replace(VERSION_RE, `const APP_VERSION = '${version}';`));
    }
    console.log(`APP_VERSION raised to ${version} in invoice.html`);
    files = describe();
  } else if (m[1] !== version) {
    page = page.replace(VERSION_RE, `const APP_VERSION = '${version}';`);
    fs.writeFileSync(html, page);
    files = describe();
  }

  const manifest = {
    app: 'wasla', format: 1, version,
    minShell: opt('min-shell') || MIN_SHELL,
    date: new Date().toISOString().slice(0, 10),
    notes: String(opt('notes') || 'تحسينات وإصلاحات').slice(0, 500),
    files,
  };
  const raw = Buffer.from(JSON.stringify(manifest, null, 1));

  fs.rmSync(out, { recursive: true, force: true });
  for (const f of files) {
    const dest = path.join(out, ...f.path.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(src, ...f.path.split('/')), dest);
  }
  fs.writeFileSync(path.join(out, 'update.json'), raw);
  fs.writeFileSync(path.join(out, 'update.json.sig'), crypto.sign(null, raw, key).toString('base64') + '\n');

  const mb = n => (n / 1048576).toFixed(2) + ' MB';
  const newFiles = prev ? files.filter(f => !(prev.files || []).some(o => o.path === f.path && o.sha256 === f.sha256)) : files;
  console.log(`\nUpdate ${version} ready in ${out}`);
  console.log(`  ${files.length} files (${mb(files.reduce((s, f) => s + f.size, 0))}); shops download ${newFiles.length} changed file(s), ${mb(newFiles.reduce((s, f) => s + f.size, 0))}`);
  for (const f of newFiles.slice(0, 15)) console.log('   + ' + f.path);
  if (newFiles.length > 15) console.log(`   … and ${newFiles.length - 15} more`);
  for (const f of removed) console.log('   - ' + f.path);
  console.log('\nNext: upload the publish folder to GitHub (double-click upload-to-github.cmd).');
})();

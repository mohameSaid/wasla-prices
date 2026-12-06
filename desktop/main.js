// «وصلة» (Wasla) — desktop shell for invoice.html (Electron)
const { app, BrowserWindow, Menu, shell, ipcMain, net } = require('electron');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Data folder: %APPDATA%\AlNourInvoice. Since 1.1.0 (Electron 22, for Windows 7 support) it is a new folder:
// an older engine must not open data written by 1.0.0 (Electron 45) — move data with ⚙️ backup export/import.
// INVOICE_TEST_USERDATA: automated tests only, keeps test data out of the real folder.
app.setPath('userData', process.env.INVOICE_TEST_USERDATA || path.join(app.getPath('appData'), 'AlNourInvoice'));

// One window only: opening the app again focuses it (avoids two windows writing the same data)
if (!app.requestSingleInstanceLock()) app.quit();

// ── License info for the page (via preload.js): device number + trial start
// Device number: derived from Windows' MachineGuid (read-only), so it stays the same after reinstalling.
// /reg:64 because this is a 32-bit app and the value lives in the 64-bit registry view.
// Trial start: a small file outside the data folder (%LOCALAPPDATA%\Wasla), so deleting app data doesn't restart the trial.
const LICENSE_DIR = process.env.INVOICE_TEST_LICDIR || path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'Wasla');
function machineGuid() {
  for (const extra of [['/reg:64'], []]) {
    try {
      const out = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', ...extra], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
      const m = out.match(/MachineGuid\s+REG_SZ\s+([0-9a-fA-F-]{36})/);
      if (m) return m[1].toLowerCase();
    } catch (e) { /* try the next way */ }
  }
  return '';
}
function readOrCreate(file, make) {
  try { const v = fs.readFileSync(file, 'utf8').trim(); if (v) return v; } catch (e) { /* create it */ }
  const v = make();
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, v); } catch (e) { /* not fatal */ }
  return v;
}
function licenseInfo() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seed = machineGuid() || readOrCreate(path.join(LICENSE_DIR, 'device-seed'), () => crypto.randomBytes(16).toString('hex'));
  const s = [...crypto.createHash('sha256').update('wasla-device:' + seed).digest().subarray(0, 12)].map(b => A[b % 32]).join('');
  const firstRun = readOrCreate(path.join(LICENSE_DIR, 'first-run'), () => new Date().toISOString().slice(0, 10));
  // INVOICE_TEST_FEED_BASE: try-app.cmd only — points the app at the local GitHub stand-in
  return {
    deviceId: `WSL-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`, firstRun, feedBase: process.env.INVOICE_TEST_FEED_BASE || '',
    appVersion: page.version, shellVersion: SHELL_VERSION, updated: !page.builtin,
  };
}
let info = null;
ipcMain.on('wasla:info', e => { if (!info) info = licenseInfo(); e.returnValue = info; });

// ── App updates («⬆️ تحديث البرنامج»): new app files (invoice.html, images/, vendor/) from the publisher's GitHub Pages.
// The setup ships app/ (built-in). An update is downloaded to <userData>/updates/<version>/ and used from the next start.
// Only files listed in an update.json signed with the publisher's key (desktop/scripts/publish-update.js), with matching
// sha256, are ever used — checked when downloading and again at every start. Shop data is not touched: every page
// version is a file:// page, so it sees the same saved invoices, customers and settings.
const SHELL_VERSION = app.getVersion();
const UPDATE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAsygdKllpMqSrODcInSIGs5Wnt9AuDKf4igRww5oEPNY=
-----END PUBLIC KEY-----
`;
const BUILTIN_DIR = path.join(__dirname, 'app');
const UPDATES_DIR = path.join(app.getPath('userData'), 'updates');
const VERSION_RE = /^\d+(\.\d+){1,3}$/;

const cmpVer = (a, b) => {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return Math.sign(d); }
  return 0;
};
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
const readJson = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; } };
const fail = (code, msg) => Object.assign(new Error(msg || code), { code });

function pageVersion(dir) {
  try { return (fs.readFileSync(path.join(dir, 'invoice.html'), 'utf8').match(/const APP_VERSION = '([\d.]+)';/) || [])[1] || '0'; } catch (e) { return '0'; }
}
// Signed update.json → checked manifest (throws 'untrusted' / 'invalid')
function readManifest(raw, sigText) {
  let ok = false;
  try { ok = crypto.verify(null, raw, UPDATE_PUBLIC_KEY, Buffer.from(String(sigText).trim(), 'base64')); } catch (e) { /* bad signature format */ }
  if (!ok) throw fail('untrusted', 'update signature is not valid');
  const m = JSON.parse(raw.toString('utf8'));
  const okPath = p => typeof p === 'string' && /^[A-Za-z0-9_@.\-]+(\/[A-Za-z0-9_@.\-]+)*$/.test(p) && !p.split('/').some(s => s === '.' || s === '..');
  if (m.app !== 'wasla' || m.format !== 1 || !VERSION_RE.test(m.version || '') || !VERSION_RE.test(m.minShell || '') || !Array.isArray(m.files)
    || !m.files.every(f => f && okPath(f.path) && /^[0-9a-f]{64}$/.test(f.sha256) && Number.isInteger(f.size) && f.size >= 0)
    || !m.files.some(f => f.path === 'invoice.html')) throw fail('invalid', 'update.json is not valid');
  return m;
}
const fileIn = (dir, rel) => path.join(dir, ...rel.split('/'));
// An installed update folder is used only if its signed list still matches every file
function verifyInstalled(dir) {
  try {
    const m = readManifest(fs.readFileSync(path.join(dir, 'update.json')), fs.readFileSync(path.join(dir, 'update.json.sig'), 'utf8'));
    return m.files.every(f => sha256(fs.readFileSync(fileIn(dir, f.path))) === f.sha256) ? m : null;
  } catch (e) { return null; }
}
const badVersions = () => readJson(path.join(UPDATES_DIR, 'bad.json')) || [];
function markBad(version) {
  try { fs.writeFileSync(path.join(UPDATES_DIR, 'bad.json'), JSON.stringify([...new Set([...badVersions(), version])])); } catch (e) { /* not fatal */ }
}
// The page to load: the installed update when it is valid, newer than the built-in page and made for this shell
function choosePage() {
  const builtin = { dir: BUILTIN_DIR, version: pageVersion(BUILTIN_DIR), builtin: true };
  const cur = readJson(path.join(UPDATES_DIR, 'current.json'));
  if (!cur || !VERSION_RE.test(cur.version || '') || badVersions().includes(cur.version)) return builtin;
  if (cmpVer(cur.version, builtin.version) <= 0) return builtin; // a newer setup was installed since
  const dir = path.join(UPDATES_DIR, cur.version);
  const m = verifyInstalled(dir);
  if (!m || m.version !== cur.version) { markBad(cur.version); return builtin; }
  if (cmpVer(m.minShell, SHELL_VERSION) > 0) return builtin;
  return { dir, version: m.version, builtin: false };
}
const page = choosePage();

function download(url, maxBytes, ms, tooLarge = 'invalid') { // tooLarge: error code when more than maxBytes arrive
  return new Promise((resolve, reject) => {
    const req = net.request({ url: url + (url.includes('?') ? '&' : '?') + 't=' + Date.now() });
    req.setHeader('Cache-Control', 'no-cache');
    const timer = setTimeout(() => { req.abort(); reject(fail('offline', 'timeout')); }, ms);
    const done = (fn, v) => { clearTimeout(timer); fn(v); };
    req.on('response', res => {
      if (res.statusCode !== 200) { done(reject, fail(res.statusCode === 404 ? 'missing' : 'offline', 'HTTP ' + res.statusCode)); return; }
      const chunks = []; let n = 0;
      res.on('data', c => { n += c.length; if (n > maxBytes) { req.abort(); done(reject, fail(tooLarge, 'file too large')); } else chunks.push(c); });
      res.on('end', () => done(resolve, Buffer.concat(chunks)));
      res.on('error', e => done(reject, fail('offline', e.message)));
    });
    req.on('error', e => done(reject, fail('offline', e.message)));
    req.end();
  });
}
let pending = null; // last checked update: { base, manifest, raw, sig }

function updateBase(base) {
  base = String(base || '').trim().replace(/\/?$/, '/');
  const test = process.env.INVOICE_TEST_FEED_BASE; // try-app.cmd / automated tests: local stand-in for GitHub
  if (!/^https:\/\/[^\s/]+\//i.test(base) && !(test && base === test.replace(/\/?$/, '/'))) throw fail('invalid', 'updates address must be https');
  return base + 'app/';
}
async function checkUpdate(base) {
  const appBase = updateBase(base);
  const [raw, sig] = await Promise.all([download(appBase + 'update.json', 2 * 1048576, 15000), download(appBase + 'update.json.sig', 4096, 15000)]);
  const m = readManifest(raw, sig.toString('utf8'));
  const available = cmpVer(m.version, page.version) > 0 && !badVersions().includes(m.version);
  const needsNewSetup = available && cmpVer(m.minShell, SHELL_VERSION) > 0;
  let downloadBytes = 0;
  if (available) for (const f of m.files) { try { if (sha256(fs.readFileSync(fileIn(page.dir, f.path))) === f.sha256) continue; } catch (e) { /* new file */ } downloadBytes += f.size; }
  pending = available && !needsNewSetup ? { appBase, manifest: m, raw, sig } : null;
  return { ok: true, available, needsNewSetup, version: m.version, notes: String(m.notes || ''), date: String(m.date || ''), downloadBytes, current: page.version };
}
async function installUpdate(progress) {
  if (!pending) throw fail('invalid', 'check for updates first');
  const { appBase, manifest: m, raw, sig } = pending;
  const tmp = path.join(UPDATES_DIR, m.version + '.partial'), final = path.join(UPDATES_DIR, m.version);
  fs.rmSync(tmp, { recursive: true, force: true });
  try {
    fs.mkdirSync(tmp, { recursive: true });
    const todo = [];
    for (const f of m.files) { // unchanged files are copied from the running page's folder (also from inside app.asar)
      let have = null;
      try { have = fs.readFileSync(fileIn(page.dir, f.path)); } catch (e) { /* not there */ }
      if (have && sha256(have) === f.sha256) { fs.mkdirSync(path.dirname(fileIn(tmp, f.path)), { recursive: true }); fs.writeFileSync(fileIn(tmp, f.path), have); }
      else todo.push(f);
    }
    const total = todo.reduce((s, f) => s + f.size, 0);
    let done = 0;
    progress({ done, total });
    for (const f of todo) {
      const buf = await download(appBase + f.path.split('/').map(encodeURIComponent).join('/'), f.size, 120000, 'corrupt');
      if (buf.length !== f.size || sha256(buf) !== f.sha256) throw fail('corrupt', 'file changed or damaged: ' + f.path);
      fs.mkdirSync(path.dirname(fileIn(tmp, f.path)), { recursive: true });
      fs.writeFileSync(fileIn(tmp, f.path), buf);
      done += f.size;
      progress({ done, total });
    }
    fs.writeFileSync(path.join(tmp, 'update.json'), raw);
    fs.writeFileSync(path.join(tmp, 'update.json.sig'), sig);
    if (!verifyInstalled(tmp)) throw fail('corrupt', 'downloaded files do not match');
    fs.rmSync(final, { recursive: true, force: true });
    fs.renameSync(tmp, final);
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e.code ? e : fail('disk', e.message);
  }
  fs.writeFileSync(path.join(UPDATES_DIR, 'current.json'), JSON.stringify({ version: m.version, minShell: m.minShell, installed: new Date().toISOString() }));
  // keep the new version and the one running now (in case the new one fails); remove older ones
  for (const name of fs.readdirSync(UPDATES_DIR)) {
    const p = path.join(UPDATES_DIR, name);
    if (name === m.version || (!page.builtin && p === page.dir) || !fs.statSync(p).isDirectory()) continue;
    fs.rmSync(p, { recursive: true, force: true });
  }
  pending = null;
  return { ok: true, version: m.version };
}
const asResult = p => p.catch(e => ({ ok: false, error: e.code || 'disk', message: String(e.message || e) }));
ipcMain.handle('wasla:update-check', (e, base) => asResult(checkUpdate(base)));
ipcMain.handle('wasla:update-install', e => asResult(installUpdate(p => { if (!e.sender.isDestroyed()) e.sender.send('wasla:update-progress', p); })));
ipcMain.on('wasla:restart', () => { app.relaunch(); app.quit(); });

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    show: false,
    backgroundColor: '#f0f4f8', // window icon comes from the .exe (set by electron-builder)
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: path.join(__dirname, 'preload.js') },
  });
  win.loadFile(path.join(page.dir, 'invoice.html'));
  win.once('ready-to-show', () => { win.maximize(); win.show(); });

  const wc = win.webContents;

  // An updated page that fails to open (or crashes in its first minute) is set aside: restart on the built-in page
  if (!page.builtin) {
    const started = Date.now();
    const fallBack = () => { markBad(page.version); app.relaunch(); app.exit(0); };
    wc.on('did-fail-load', (e, code, desc, url, isMainFrame) => { if (isMainFrame) fallBack(); });
    wc.on('render-process-gone', () => { if (Date.now() - started < 60000) fallBack(); });
  }

  // Links that leave the app (WhatsApp share) open in the default browser
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) openExternal(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:')) { e.preventDefault(); openExternal(url); }
  });

  // Downloads (PDF invoice, backup file) → "Save as" dialog, starting in Documents
  wc.session.on('will-download', (e, item) => {
    const testDir = process.env.INVOICE_TEST_DOWNLOADS; // automated tests only
    if (testDir) item.setSavePath(path.join(testDir, item.getFilename()));
    else item.setSaveDialogOptions({ defaultPath: path.join(app.getPath('documents'), item.getFilename()) });
  });

  // No menu bar (keeps the app's Alt+P / Alt+N / Alt+T shortcuts) — zoom and full screen by keyboard
  wc.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.control && (input.key === '=' || input.key === '+')) { wc.setZoomLevel(wc.getZoomLevel() + 0.5); e.preventDefault(); }
    else if (input.control && input.key === '-') { wc.setZoomLevel(wc.getZoomLevel() - 0.5); e.preventDefault(); }
    else if (input.control && input.key === '0') { wc.setZoomLevel(0); e.preventDefault(); }
    else if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });

  win.on('closed', () => { win = null; });
}

function openExternal(url) {
  const log = process.env.INVOICE_TEST_EXTERNAL_LOG; // automated tests only
  if (log) fs.appendFileSync(log, url + '\n');
  else shell.openExternal(url);
}

app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
});

app.on('window-all-closed', () => app.quit());

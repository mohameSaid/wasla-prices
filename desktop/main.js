// «وصلة» (Wasla) — desktop shell for invoice.html (Electron)
const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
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
  return { deviceId: `WSL-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`, firstRun, feedBase: process.env.INVOICE_TEST_FEED_BASE || '' };
}
let info = null;
ipcMain.on('wasla:info', e => { if (!info) info = licenseInfo(); e.returnValue = info; });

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
  win.loadFile(path.join(__dirname, 'app', 'invoice.html'));
  win.once('ready-to-show', () => { win.maximize(); win.show(); });

  const wc = win.webContents;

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

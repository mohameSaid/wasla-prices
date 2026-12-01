// Gives the page its device number + trial start (read by main.js) — nothing else is exposed
const { contextBridge, ipcRenderer } = require('electron');

let info = {};
try { info = ipcRenderer.sendSync('wasla:info') || {}; } catch (e) { /* the page falls back to its own number */ }
contextBridge.exposeInMainWorld('waslaDesktop', Object.freeze({
  deviceId: String(info.deviceId || ''),
  firstRun: String(info.firstRun || ''),
  feedBase: String(info.feedBase || ''),
}));

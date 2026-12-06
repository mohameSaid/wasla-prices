// Gives the page its device number + trial start (read by main.js) and the app-update calls — nothing else is exposed
const { contextBridge, ipcRenderer } = require('electron');

let info = {};
try { info = ipcRenderer.sendSync('wasla:info') || {}; } catch (e) { /* the page falls back to its own number */ }
contextBridge.exposeInMainWorld('waslaDesktop', Object.freeze({
  deviceId: String(info.deviceId || ''),
  firstRun: String(info.firstRun || ''),
  feedBase: String(info.feedBase || ''),
  appVersion: String(info.appVersion || ''),
  shellVersion: String(info.shellVersion || ''),
  updated: info.updated === true,
  update: Object.freeze({
    check: base => ipcRenderer.invoke('wasla:update-check', String(base || '')),
    install: onProgress => {
      const listener = (e, p) => { try { if (typeof onProgress === 'function') onProgress({ done: +p.done || 0, total: +p.total || 0 }); } catch (x) { /* page callback */ } };
      ipcRenderer.on('wasla:update-progress', listener);
      return ipcRenderer.invoke('wasla:update-install').finally(() => ipcRenderer.removeListener('wasla:update-progress', listener));
    },
    restart: () => ipcRenderer.send('wasla:restart'),
  }),
}));

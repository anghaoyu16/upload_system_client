const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('recordHud', {
  onState: (cb) => {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('rec-hud-state', (e, st) => { try { cb(st || {}); } catch (err) {} });
  },
  action: (act) => ipcRenderer.send('rec-hud-action', String(act || ''))
});

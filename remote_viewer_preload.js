const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('remoteViewer', {
  onFrame: (cb) => { if (typeof cb === 'function') ipcRenderer.on('ra-frame', (event, buf) => cb(buf)); },
  onStatus: (cb) => { if (typeof cb === 'function') ipcRenderer.on('ra-viewer-status', (event, st) => cb(st)); },
  onInit: (cb) => { if (typeof cb === 'function') ipcRenderer.on('ra-viewer-init', (event, info) => cb(info)); },
  sendInput: (ev) => ipcRenderer.send('ra-viewer-input', ev),
  disconnect: () => ipcRenderer.send('ra-viewer-disconnect'),
  close: () => ipcRenderer.send('ra-viewer-close'),
  minimize: () => ipcRenderer.send('ra-viewer-minimize'),
  maximize: () => ipcRenderer.send('ra-viewer-maximize'),
  toggleFullscreen: () => ipcRenderer.send('ra-viewer-fullscreen'),
  onMaximized: (cb) => { if (typeof cb === 'function') ipcRenderer.on('ra-viewer-maximized', (event, v) => cb(!!v)); }
});

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('demoStage', {
  onData: (cb) => { if (typeof cb === 'function') ipcRenderer.on('demo-stage-data', (event, data) => cb(data || {})); },
  jump: (index) => ipcRenderer.send('demo-stage-jump', index),
  exit: () => ipcRenderer.send('demo-stage-exit')
});

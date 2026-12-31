const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('demoStage', {
  onData: (cb) => { if (typeof cb === 'function') ipcRenderer.on('demo-stage-data', (event, data) => cb(data || {})); },
  exit: () => ipcRenderer.send('demo-stage-exit')
});

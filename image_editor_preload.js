const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('imageEditor', {
  getSource: () => ipcRenderer.invoke('image-editor-get-source'),
  copy: (dataUrl) => ipcRenderer.invoke('image-editor-copy', dataUrl),
  save: (payload) => ipcRenderer.invoke('image-editor-save', payload || {}),
  close: () => ipcRenderer.send('image-editor-close'),
  minimize: () => ipcRenderer.send('image-editor-win-minimize'),
  toggleMaximize: () => ipcRenderer.invoke('image-editor-win-maximize'),
  onMaximizeChange: (cb) => {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('image-editor-win-state', (e, isMax) => cb(!!isMax));
  },
  submit: (payload) => ipcRenderer.invoke('image-editor-submit', payload || {}),
  onSubmitResult: (cb) => {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('image-editor-submit-result', (e, r) => cb(r || {}));
  }
});

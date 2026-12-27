const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('recFrame', {
  onCountdownStart: (cb) => {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('rec-frame-countdown-start', function () { try { cb(); } catch (e) {} });
  },
  countdownDone: () => ipcRenderer.send('rec-frame-countdown-done')
});

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ssOverlay', {
  onInit: function (cb) {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('ss-overlay-init', function (e, d) { try { cb(d || {}); } catch (err) {} });
  },
  onCancel: function (cb) {
    if (typeof cb !== 'function') return;
    ipcRenderer.on('ss-overlay-cancel', function () { try { cb(); } catch (err) {} });
  },
  pickWindow: function (hwnd) { ipcRenderer.send('ss-overlay-pick-window', hwnd); },
  pickRegion: function (payload) { ipcRenderer.send('ss-overlay-pick-region', payload || {}); },
  pickRecord: function (payload) { ipcRenderer.send('ss-overlay-record', payload || {}); },
  setMode: function (mode) { ipcRenderer.send('ss-overlay-mode', mode === 'record' ? 'record' : 'shot'); },
  onMode: function (cb) { if (typeof cb !== 'function') return; ipcRenderer.on('ss-overlay-set-mode', function (e, m) { try { cb(m === 'record' ? 'record' : 'shot'); } catch (err) {} }); },
  cancel: function () { ipcRenderer.send('ss-overlay-cancel'); },
  edit: function (payload) { ipcRenderer.send('ss-overlay-edit', payload || {}); },
  ready: function () { try { ipcRenderer.send('ss-overlay-ready'); } catch (e) {} }
});

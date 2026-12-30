const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('trayAPI', {
  hide: () => ipcRenderer.send('tray-panel-hide'),
  setHeight: (h) => ipcRenderer.send('tray-panel-height', h),
  openMain: () => ipcRenderer.send('tray-panel-open-main'),
  quit: () => ipcRenderer.send('tray-panel-quit'),
  getState: () => ipcRenderer.invoke('tray-panel-state'),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('tray-panel-set-always-on-top', flag),
  setClickThrough: (flag) => ipcRenderer.invoke('tray-panel-set-click-through', flag),
  setDarkMode: (flag) => ipcRenderer.invoke('tray-panel-set-dark-mode', flag),
  vpnStatus: () => ipcRenderer.invoke('vpn-status'),
  vpnProxies: () => ipcRenderer.invoke('vpn-proxies'),
  vpnSelectProxy: (payload) => ipcRenderer.invoke('vpn-select-proxy', payload),
  vpnSetSystemProxy: (enable) => ipcRenderer.invoke('vpn-system-proxy', enable),
  onShown: (cb) => { const h = () => cb(); ipcRenderer.on('tray-panel-show', h); return () => ipcRenderer.removeListener('tray-panel-show', h); },
  onVpnStatus: (cb) => { const h = (e, d) => cb(d); ipcRenderer.on('vpn-status', h); return () => ipcRenderer.removeListener('vpn-status', h); }
});

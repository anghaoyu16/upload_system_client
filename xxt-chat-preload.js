const { contextBridge, ipcRenderer } = require('electron');

const api = {
  register: () => ipcRenderer.invoke('xxt-chat-register'),
  load: () => ipcRenderer.invoke('xxt-chat-load'),
  sync: () => ipcRenderer.invoke('xxt-chat-sync'),
  history: (key) => ipcRenderer.invoke('xxt-chat-history', key),
  send: (payload) => ipcRenderer.invoke('xxt-chat-send', payload),
  shake: (key) => ipcRenderer.invoke('xxt-chat-shake', key),
  call: (puid) => ipcRenderer.invoke('xxt-official-audio-call', String(puid || '')),
  markRead: (key) => ipcRenderer.invoke('xxt-chat-read', key),
  active: (key) => ipcRenderer.invoke('xxt-chat-active', key),
  openConv: (payload) => ipcRenderer.invoke('xxt-chat-open-conv', payload),
  special: (type) => ipcRenderer.invoke('xxt-chat-special', type),
  shakeLocal: () => ipcRenderer.invoke('shake-window'),
  onEvent: (cb) => ipcRenderer.on('xxt-chat-event', (event, data) => { try { cb(data); } catch (e) {} })
};

try { contextBridge.exposeInMainWorld('xxtChat', api); } catch (e) { window.xxtChat = api; }

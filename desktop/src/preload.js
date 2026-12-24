const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('stellaDesktop', {
  isDesktop: true,
  platform: process.platform,
  minimize: () => ipcRenderer.send('window:minimize'),
  maximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),
  notify: (title, body) => ipcRenderer.send('app:notify', { title, body }),
  getDesktopPrefs: () => ipcRenderer.invoke('prefs:get'),
  setDesktopPrefs: (patch) => ipcRenderer.invoke('prefs:set', patch),
  onToggleVoice: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('shortcut:voice', listener);
    return () => ipcRenderer.removeListener('shortcut:voice', listener);
  },
  onNewChat: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('shortcut:new-chat', listener);
    return () => ipcRenderer.removeListener('shortcut:new-chat', listener);
  },
});

const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('bjtuNative', {
  load: () => ipcRenderer.invoke('data:load'),
  save: (snapshot) => ipcRenderer.invoke('data:save', snapshot),
  openExternal: (url) => ipcRenderer.invoke('links:open', url),
  openAdminWindow: (url) => ipcRenderer.invoke('admin:open', url),
  exportFile: (name, data) => ipcRenderer.invoke('data:export', name, data),
})

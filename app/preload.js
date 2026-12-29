'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('appAPI', {
  loadState: () => ipcRenderer.invoke('load-state'),
  saveState: (state) => ipcRenderer.invoke('save-state', state),
  resetState: () => ipcRenderer.invoke('reset-state'),
  getBuildInfo: () => ipcRenderer.invoke('get-build-info'),
  importExcel: () => ipcRenderer.invoke('import-excel'),
  exportCsv: (content) => ipcRenderer.invoke('export-csv', content)
});

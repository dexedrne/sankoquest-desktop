'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  shortcutModifier: process.platform === 'darwin' ? 'Meta' : 'Control',
  onShortcut: callback => {
    ipcRenderer.on('desktop:shortcut', (_event, action) => callback(action));
  },
  collapse: value => ipcRenderer.invoke('desktop:collapse', value),
  spawnAlerts: alerts => ipcRenderer.invoke('desktop:spawn-alerts', alerts),
  onSpawnDue: callback => {
    ipcRenderer.on('desktop:spawn-due', (_event, name) => callback(name));
  },
  reload: () => ipcRenderer.invoke('desktop:reload'),
  onGameState: callback => {
    ipcRenderer.on('desktop:game-state', (_event, available) => callback(available));
  },
  browser: () => ipcRenderer.invoke('desktop:browser'),
  checkUpdate: () => ipcRenderer.invoke('desktop:check-update'),
  openUpdate: () => ipcRenderer.invoke('desktop:open-update'),
  wiki: query => ipcRenderer.invoke('desktop:wiki', query),
  equipment: () => ipcRenderer.invoke('desktop:equipment'),
  supplies: names => ipcRenderer.invoke('desktop:supplies', names),
  copyRestock: items => ipcRenderer.invoke('desktop:copy-restock', items),
  exportBackup: data => ipcRenderer.invoke('desktop:export-backup', data),
  restoreBackup: () => ipcRenderer.invoke('desktop:restore-backup'),
});

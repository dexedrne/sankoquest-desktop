'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  collapse: value => ipcRenderer.invoke('desktop:collapse', value),
  reload: () => ipcRenderer.invoke('desktop:reload'),
  browser: () => ipcRenderer.invoke('desktop:browser'),
  equipment: () => ipcRenderer.invoke('desktop:equipment'),
  supplies: names => ipcRenderer.invoke('desktop:supplies', names),
});

'use strict';

const { contextBridge, ipcRenderer } = require('electron');

async function invoke(channel, payload) {
  const response = await ipcRenderer.invoke(channel, payload);
  if (!response || response.ok !== true) {
    throw new Error(response?.error || 'The main process rejected the request.');
  }
  return response.data;
}

const subscribe = (channel) => (callback) => {
  if (typeof callback !== 'function') return () => {};
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

// The live bar gets a deliberately narrow surface: no file dialogs, no import,
// no drag-and-drop, no raw window controls beyond hiding itself.
contextBridge.exposeInMainWorld('lynxLive', {
  system: {
    info: () => invoke('system:info'),
  },
  settings: {
    get: () => invoke('settings:get'),
    set: (patch) => invoke('settings:set', patch),
    onChanged: subscribe('settings:changed'),
  },
  roblox: {
    status: () => invoke('roblox:status'),
    preset: (preset) => invoke('roblox:preset', { preset }),
    setFlag: (key, value) => invoke('fflags:set-custom', { key, value }),
    onChanged: subscribe('roblox:changed'),
  },
  shaders: {
    list: () => invoke('shaders:list'),
    setActive: (id, active) => invoke('shaders:active', { id, active }),
    onChanged: subscribe('shaders:changed'),
  },
  extensions: {
    list: () => invoke('extensions:list'),
    run: (id, action) => invoke('extensions:run', { id, action }),
    onChanged: subscribe('extensions:changed'),
  },
  activity: {
    onNew: subscribe('activity:new'),
  },
  hide: () => invoke('livebar:hide'),
});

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

contextBridge.exposeInMainWorld('lynx', {
  system: {
    info: () => invoke('system:info'),
  },
  settings: {
    get: () => invoke('settings:get'),
    set: (patch) => invoke('settings:set', patch),
    reset: () => invoke('settings:reset'),
    onChanged: subscribe('settings:changed'),
  },
  roblox: {
    status: () => invoke('roblox:status'),
    catalog: () => invoke('fflags:catalog'),
    apply: (payload) => invoke('roblox:apply', payload),
    preset: (preset) => invoke('roblox:preset', { preset }),
    backups: () => invoke('roblox:backups'),
    restore: (id) => invoke('roblox:restore', { id }),
    exportConfig: () => invoke('roblox:export'),
    importConfig: () => invoke('roblox:import'),
    setFlag: (key, value) => invoke('fflags:set-custom', { key, value }),
    onChanged: subscribe('roblox:changed'),
  },
  nvidia: {
    status: () => invoke('nvidia:status'),
    save: (payload) => invoke('nvidia:save', payload),
    remove: (id) => invoke('nvidia:remove', { id }),
    compare: (left, right) => invoke('nvidia:compare', { left, right }),
    exportProfiles: () => invoke('nvidia:export'),
    importProfiles: () => invoke('nvidia:import'),
    driver: () => invoke('nvidia:driver'),
    applyDriver: (entries, confirm) => invoke('nvidia:driver-apply', { entries, confirm }),
    resetDriver: (confirm) => invoke('nvidia:driver-reset', { confirm }),
    driverBackups: () => invoke('nvidia:driver-backups'),
    restoreDriverBackup: (id, confirm) => invoke('nvidia:driver-restore', { id, confirm }),
    onChanged: subscribe('nvidia:changed'),
  },
  extensions: {
    list: () => invoke('extensions:list'),
    install: () => invoke('extensions:install'),
    remove: (id) => invoke('extensions:remove', { id }),
    setEnabled: (id, enabled) => invoke('extensions:enable', { id, enabled }),
    setPermissions: (id, permissions) => invoke('extensions:permissions', { id, permissions }),
    rate: (id, rating) => invoke('extensions:rate', { id, rating }),
    run: (id, action) => invoke('extensions:run', { id, action }),
    onChanged: subscribe('extensions:changed'),
  },
  shaders: {
    list: () => invoke('shaders:list'),
    setActive: (id, active) => invoke('shaders:active', { id, active }),
    setParam: (id, key, value) => invoke('shaders:param', { id, key, value }),
    importPacks: () => invoke('shaders:import'),
    exportPacks: () => invoke('shaders:export'),
    remove: (id) => invoke('shaders:remove', { id }),
    onChanged: subscribe('shaders:changed'),
  },
  activity: {
    list: (limit) => invoke('activity:list', { limit }),
    clear: () => invoke('activity:clear'),
    onNew: subscribe('activity:new'),
  },
  livebar: {
    toggle: () => invoke('livebar:toggle'),
    hide: () => invoke('livebar:hide'),
    status: () => invoke('livebar:status'),
    onVisible: subscribe('livebar:visible'),
  },
  window: {
    minimize: () => invoke('window:minimize'),
    maximize: () => invoke('window:maximize'),
    close: () => invoke('window:close'),
    openExternal: (url) => invoke('window:open-external', { url }),
  },
});

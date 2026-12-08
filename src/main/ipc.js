'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { ipcMain, dialog, shell, app, BrowserWindow } = require('electron');
const { broadcast, windowControls, shortcutStatus, toggleLiveBar, hideLiveBar, getLiveBar } = require('./modules/windows');

const ok = (data) => ({ ok: true, data });
const fail = (error) => ({ ok: false, error: error?.message ? error.message : String(error) });

function registerIpc(context) {
  const { settings, activity, roblox, nvidia, shaders, extensions, core, getMainWindow } = context;

  const handler = (channel, fn) => {
    ipcMain.handle(channel, async (event, payload) => {
      try {
        return ok(await fn(payload, event));
      } catch (error) {
        return fail(error);
      }
    });
  };

  const parentWindow = () => getMainWindow() || BrowserWindow.getFocusedWindow() || undefined;

  const pickOpen = async (filters) => {
    const options = { properties: ['openFile'], filters };
    const win = parentWindow();
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    return result.canceled ? null : result.filePaths[0];
  };

  const pickSave = async (defaultPath, filters) => {
    const options = { defaultPath, filters };
    const win = parentWindow();
    const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    return result.canceled ? null : result.filePath;
  };

  const readJson = (file) => {
    const stat = fs.statSync(file);
    if (stat.size > 2 * 1024 * 1024) throw new Error('File is too large to import');
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    } catch {
      throw new Error('File is not valid JSON');
    }
  };

  const writeJson = (file, payload) => {
    fs.writeFileSync(file, JSON.stringify(payload, null, 2), 'utf8');
    return file;
  };

  const announceSettings = () => broadcast('settings:changed', settings.get());
  const announceRoblox = () => broadcast('roblox:changed', null);
  const announceShaders = () => broadcast('shaders:changed', null);
  const announceExtensions = () => broadcast('extensions:changed', null);
  const announceNvidia = () => broadcast('nvidia:changed', null);

  /* ---------------------------------------------------------------- system */
  handler('system:info', () => ({
    appVersion: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    versions: { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node },
    dataDir: app.getPath('userData'),
    shortcut: shortcutStatus(),
    profile: settings.get().profile,
    core: core?.status() || null,
  }));

  /* -------------------------------------------------------------- settings */
  handler('settings:get', () => settings.get());
  handler('settings:set', (patch) => {
    const next = settings.set({ ...settings.get(), ...(patch || {}) });
    announceSettings();
    return next;
  });
  handler('settings:reset', () => {
    const next = settings.reset();
    activity.add('settings', 'Reset appearance and layout to defaults.');
    announceSettings();
    return next;
  });

  /* ---------------------------------------------------------------- roblox */
  handler('roblox:status', () => roblox.status({ force: true }));
  handler('fflags:catalog', () => ({
    flags: roblox.catalog(),
    presets: roblox.presets(),
  }));
  handler('roblox:apply', async ({ values, reason } = {}) => {
    const result = await roblox.apply(values, { source: 'manual', reason: reason || 'manual edit' });
    announceSettings();
    announceRoblox();
    return result;
  });
  handler('roblox:preset', async ({ preset } = {}) => {
    const result = await roblox.applyPreset(preset);
    announceSettings();
    announceRoblox();
    return result;
  });
  handler('roblox:backups', () => roblox.listBackups());
  handler('roblox:restore', async ({ id } = {}) => {
    const result = await roblox.restoreBackup(id);
    announceSettings();
    announceRoblox();
    return result;
  });
  handler('roblox:export', async () => {
    const file = await pickSave('lynx-flags.json', [{ name: 'LYNX flag configuration', extensions: ['json'] }]);
    if (!file) return { canceled: true };
    writeJson(file, await roblox.exportPayload());
    activity.add('fflags', `Exported flag configuration to ${path.basename(file)}.`);
    return { exported: file };
  });
  handler('roblox:import', async () => {
    const file = await pickOpen([{ name: 'LYNX flag configuration', extensions: ['json'] }]);
    if (!file) return { canceled: true };
    const result = await roblox.importPayload(readJson(file));
    announceSettings();
    announceRoblox();
    return result;
  });
  handler('fflags:set-custom', async ({ key, value } = {}) => {
    const result = await roblox.apply({ [String(key)]: value }, { source: 'manual', reason: 'custom flag' });
    announceSettings();
    announceRoblox();
    return result;
  });

  /* ---------------------------------------------------------------- nvidia */
  handler('nvidia:status', () => nvidia.status());
  handler('nvidia:save', async (payload) => {
    const result = await nvidia.saveProfile(payload || {});
    announceNvidia();
    return result;
  });
  handler('nvidia:remove', ({ id } = {}) => {
    const result = nvidia.removeProfile(id);
    announceNvidia();
    return result;
  });
  handler('nvidia:compare', ({ left, right } = {}) => nvidia.compareProfiles(left, right));
  handler('nvidia:driver', () => nvidia.driverProfile());
  handler('nvidia:driver-apply', async ({ entries, confirm } = {}) => {
    const result = await nvidia.applyDriver(entries, { confirm: Boolean(confirm) });
    announceNvidia();
    return result;
  });
  handler('nvidia:driver-reset', async ({ confirm } = {}) => {
    const result = await nvidia.resetDriver({ confirm: Boolean(confirm) });
    announceNvidia();
    return result;
  });
  handler('nvidia:driver-backups', () => nvidia.listDriverBackups());
  handler('nvidia:driver-restore', async ({ id, confirm } = {}) => {
    const result = await nvidia.restoreDriverBackup(id, { confirm: Boolean(confirm) });
    announceNvidia();
    return result;
  });
  handler('nvidia:export', async () => {
    const file = await pickSave('lynx-nvidia-profiles.json', [{ name: 'LYNX NVIDIA profiles', extensions: ['json'] }]);
    if (!file) return { canceled: true };
    writeJson(file, nvidia.exportPayload());
    activity.add('nvidia', `Exported ${nvidia.listProfiles().length} local profile(s).`);
    return { exported: file };
  });
  handler('nvidia:import', async () => {
    const file = await pickOpen([{ name: 'LYNX NVIDIA profiles', extensions: ['json'] }]);
    if (!file) return { canceled: true };
    const result = await nvidia.importPayload(readJson(file));
    announceNvidia();
    return result;
  });

  /* ------------------------------------------------------------ extensions */
  handler('extensions:list', () => ({
    extensions: extensions.list(),
    permissions: extensions.permissionsCatalog(),
  }));
  handler('extensions:install', async () => {
    const file = await pickOpen([{ name: 'LYNX extension manifest', extensions: ['json'] }]);
    if (!file) return { canceled: true };
    const result = extensions.installFromFile(file);
    announceExtensions();
    return result;
  });
  handler('extensions:remove', ({ id } = {}) => {
    const result = extensions.remove(id);
    announceExtensions();
    return result;
  });
  handler('extensions:enable', ({ id, enabled } = {}) => {
    const result = extensions.setEnabled(id, Boolean(enabled));
    announceExtensions();
    return result;
  });
  handler('extensions:permissions', ({ id, permissions } = {}) => {
    const result = extensions.setPermissions(id, permissions);
    announceExtensions();
    return result;
  });
  handler('extensions:rate', ({ id, rating } = {}) => {
    const result = extensions.rate(id, rating);
    announceExtensions();
    return result;
  });
  handler('extensions:run', async ({ id, action } = {}) => {
    const result = await extensions.runAction(id, action);
    announceRoblox();
    announceShaders();
    announceSettings();
    return result;
  });

  /* --------------------------------------------------------------- shaders */
  handler('shaders:list', () => shaders.list());
  handler('shaders:active', ({ id, active } = {}) => {
    const result = shaders.setActive(id, Boolean(active));
    announceShaders();
    return result;
  });
  handler('shaders:param', ({ id, key, value } = {}) => {
    const result = shaders.setParam(id, key, value);
    announceShaders();
    return result;
  });
  handler('shaders:import', async () => {
    const file = await pickOpen([{ name: 'LYNX shader packs', extensions: ['json'] }]);
    if (!file) return { canceled: true };
    const result = shaders.importPayload(readJson(file));
    announceShaders();
    return result;
  });
  handler('shaders:export', async () => {
    const file = await pickSave('lynx-shaders.json', [{ name: 'LYNX shader packs', extensions: ['json'] }]);
    if (!file) return { canceled: true };
    writeJson(file, shaders.exportPayload());
    activity.add('shader', `Exported shader library to ${path.basename(file)}.`);
    return { exported: file };
  });
  handler('shaders:remove', ({ id } = {}) => {
    const result = shaders.removeCustom(id);
    announceShaders();
    return result;
  });

  /* -------------------------------------------------------------- activity */
  handler('activity:list', ({ limit } = {}) => activity.list(limit || 40));
  handler('activity:clear', () => {
    activity.clear();
    broadcast('activity:new', null);
    return { cleared: true };
  });

  /* --------------------------------------------------------------- livebar */
  handler('livebar:toggle', () => ({ visible: toggleLiveBar(), shortcut: shortcutStatus() }));
  handler('livebar:hide', () => {
    hideLiveBar();
    return { visible: false };
  });
  handler('livebar:status', () => ({
    shortcut: shortcutStatus(),
    visible: Boolean(getLiveBar()?.isVisible()),
  }));

  /* ---------------------------------------------------------------- window */
  handler('window:minimize', () => {
    windowControls.minimize();
    return true;
  });
  handler('window:maximize', () => ({ maximized: windowControls.maximize() }));
  handler('window:close', () => {
    windowControls.close();
    return true;
  });
  handler('window:open-external', async ({ url } = {}) => {
    const parsed = new URL(String(url));
    if (parsed.protocol !== 'https:') throw new Error('Only https links can be opened');
    await shell.openExternal(parsed.toString());
    return { opened: parsed.toString() };
  });
}

module.exports = { registerIpc };

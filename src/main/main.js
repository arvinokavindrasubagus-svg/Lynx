'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, globalShortcut, session, shell } = require('electron');

app.setName('LYNX');
app.setAppUserModelId('com.lynx.desktop');

// Screenshot runs get their own data folder so they never touch real settings.
if (process.env.LYNX_CAPTURE) {
  const captureProfile = path.join(process.env.LYNX_CAPTURE, 'profile');
  fs.mkdirSync(captureProfile, { recursive: true });
  app.setPath('userData', captureProfile);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  const windows = require('./modules/windows');
  const { registerIpc } = require('./ipc');
  const { Settings } = require('./modules/settings');
  const { Activity } = require('./modules/activity');
  const { Roblox } = require('./modules/roblox');
  const { Nvidia } = require('./modules/nvidia');
  const { Shaders } = require('./modules/shaders');
  const { Extensions } = require('./modules/extensions');
  const { CoreClient, resolveCorePath } = require('./core/client');
  const { catalogPath } = require('./lib/catalog');

  let core = null;

  function bootstrap() {
    const settings = new Settings();
    const activity = new Activity();

    if (!core) {
      core = new CoreClient({
        exePath: resolveCorePath(app),
        dataDir: app.getPath('userData'),
        catalogPath: catalogPath(),
      });
    }

    // Every recorded event is pushed to the renderers so the log stays live.
    const record = activity.add.bind(activity);
    activity.add = (kind, text, meta) => {
      const event = record(kind, text, meta);
      windows.broadcast('activity:new', event);
      return event;
    };

    const roblox = new Roblox({ settings, activity, core });
    const nvidia = new Nvidia({ activity, core });
    const shaders = new Shaders({ activity });

    const extensions = new Extensions({
      activity,
      handlers: {
        async applyFlags(values, name) {
          const result = await roblox.apply(values, {
            source: 'extension',
            reason: `extension: ${name}`,
          });
          windows.broadcast('settings:changed', settings.get());
          windows.broadcast('roblox:changed', null);
          return result;
        },
        async setProfile(profile) {
          const result = await roblox.applyPreset(profile);
          windows.broadcast('settings:changed', settings.get());
          windows.broadcast('roblox:changed', null);
          return result;
        },
        toggleShader(id, active) {
          const result = shaders.setActive(id, active);
          windows.broadcast('shaders:changed', null);
          return result;
        },
        async openExternal(url) {
          const parsed = new URL(url);
          if (parsed.protocol !== 'https:') throw new Error('Only https links can be opened');
          await shell.openExternal(parsed.toString());
        },
      },
    });

    registerIpc({
      settings,
      activity,
      roblox,
      nvidia,
      shaders,
      extensions,
      core,
      getLiveBar: windows.getLiveBar,
      getMainWindow: windows.getMainWindow,
    });

    windows.createMainWindow();
    windows.createLiveBar();
    const registered = windows.registerLiveBarShortcut();
    activity.add(
      'app',
      registered
        ? 'LYNX started. Ctrl+Alt+L is registered with Windows.'
        : 'LYNX started, but Ctrl+Alt+L could not be registered (another app may own it).',
    );
  }

  app.on('second-instance', () => {
    const main = windows.getMainWindow();
    if (!main) return;
    if (main.isMinimized()) main.restore();
    main.show();
    main.focus();
  });

  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => {
      callback(false);
    });
    session.defaultSession.setPermissionCheckHandler(() => false);

    bootstrap();

    // Development-only screenshot pass, see scripts/capture.js.
    if (process.env.LYNX_CAPTURE) {
      require(path.join(__dirname, '..', '..', 'scripts', 'capture'))
        .run({ windows, app, captureDir: process.env.LYNX_CAPTURE })
        .catch((error) => {
          console.error('[capture] failed:', error);
          app.exit(1);
        });
    }

    app.on('activate', () => {
      if (!windows.getMainWindow()) {
        bootstrap();
      }
    });
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    core?.stop();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

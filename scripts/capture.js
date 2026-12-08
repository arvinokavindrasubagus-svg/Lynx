'use strict';

/**
 * Development-only visual smoke test.
 *
 * `LYNX_CAPTURE=<dir> npm start` boots the real application, walks every route,
 * captures a screenshot of each one plus the live control bar, then exits.
 * Not loaded unless the environment variable is set.
 */
const fs = require('node:fs');
const path = require('node:path');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const waitForLoad = (contents) =>
  new Promise((resolve) => {
    if (!contents.isLoading()) {
      resolve();
      return;
    }
    contents.once('did-finish-load', resolve);
  });

const ROUTES = ['dashboard', 'flags', 'shaders', 'gpu', 'extensions', 'appearance'];

async function run({ windows, app, captureDir }) {
  const main = windows.getMainWindow();
  if (!main) throw new Error('Main window was not created');
  const bar = windows.getLiveBar();

  fs.mkdirSync(captureDir, { recursive: true });
  main.webContents.setBackgroundThrottling(false);
  await waitForLoad(main.webContents);
  // The first dashboard render includes the GPU query, which may shell out.
  await wait(2600);

  for (const route of ROUTES) {
    await main.webContents.executeJavaScript(`location.hash = '#/${route}'; true`);
    await wait(route === 'dashboard' ? 1400 : 1200);
    const image = await main.webContents.capturePage();
    fs.writeFileSync(path.join(captureDir, `${route}.png`), image.toPNG());
    console.log(`[capture] ${route}.png`);
  }

  await main.webContents.executeJavaScript("location.hash = '#/dashboard'; true");
  await wait(900);

  // Verify the below-the-fold quick controls and activity panels too.
  await main.webContents.executeJavaScript(
    "document.querySelector('.main').scrollTop = document.querySelector('.main').scrollHeight; true",
  );
  await wait(500);
  const bottom = await main.webContents.capturePage();
  fs.writeFileSync(path.join(captureDir, 'dashboard-bottom.png'), bottom.toPNG());
  console.log('[capture] dashboard-bottom.png');

  await main.webContents.executeJavaScript("document.querySelector('.main').scrollTop = 0; true");
  await wait(400);

  if (bar) {
    bar.webContents.setBackgroundThrottling(false);
    await waitForLoad(bar.webContents);
    windows.showLiveBar();
    await wait(1400);
    const image = await bar.webContents.capturePage();
    fs.writeFileSync(path.join(captureDir, 'livebar.png'), image.toPNG());
    console.log('[capture] livebar.png');
  }

  console.log(`[capture] done -> ${captureDir}`);
  app.exit(0);
}

module.exports = { run };

'use strict';

/**
 * Runs the app with LYNX_CAPTURE set, producing one PNG per view plus the live
 * control bar under artifacts/screenshots. The capture profile is isolated
 * from the real LYNX data folder.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const electron = require('electron');

const root = path.join(__dirname, '..');
const outDir = path.join(root, 'artifacts', 'screenshots');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const result = spawnSync(electron, [root], {
  cwd: root,
  env: { ...process.env, LYNX_CAPTURE: outDir },
  stdio: 'inherit',
});

process.exit(result.status ?? 1);

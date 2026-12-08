'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

/**
 * The flag catalog lives in one place: src/shared/fflags.json. The packaged
 * app bundles it beside lynx-core.exe as an extra resource, and the native
 * core receives that exact path on startup. The UI reads the same file.
 */
function catalogPath() {
  if (process.env.LYNX_FFLAGS) return path.resolve(process.env.LYNX_FFLAGS);
  if (app.isPackaged) return path.join(process.resourcesPath, 'fflags.json');
  return path.join(app.getAppPath(), 'src', 'shared', 'fflags.json');
}

let cached = null;
let cachedPath = null;

function loadCatalog() {
  const file = catalogPath();
  if (cached && cachedPath === file) return cached;

  const parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Flag catalog is not a JSON object');
  }
  if (!Array.isArray(parsed.flags) || !Array.isArray(parsed.presets)) {
    throw new Error('Flag catalog is missing its flags or presets arrays');
  }

  cached = {
    flags: parsed.flags,
    presets: parsed.presets,
    categories: Array.isArray(parsed.categories) ? parsed.categories : [],
  };
  cachedPath = file;
  return cached;
}

module.exports = { catalogPath, loadCatalog };

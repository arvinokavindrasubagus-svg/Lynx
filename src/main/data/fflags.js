'use strict';

/**
 * Flag catalog shim.
 *
 * The data itself lives in src/shared/fflags.json so the Electron UI and the
 * native C++ core validate and apply exactly the same keys. This module only
 * exposes the shared document in the shape the main process already used.
 */
const { loadCatalog } = require('../lib/catalog');

const { flags: FLAGS, presets: PRESETS, categories: CATEGORIES } = loadCatalog();

module.exports = { FLAGS, PRESETS, CATEGORIES };

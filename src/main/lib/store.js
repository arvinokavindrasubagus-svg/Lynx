'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Small JSON store with atomic writes. Deliberately dependency-free.
 * Reads are cached in memory; the file on disk is the only source of truth
 * at startup, so a corrupt file falls back to defaults instead of crashing.
 */
class JsonStore {
  constructor(file, defaults = {}) {
    this.file = file;
    this.defaults = defaults;
    this.data = null;
  }

  _load() {
    if (this.data) return this.data;
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      this.data = { ...structuredClone(this.defaults), ...parsed };
    } catch {
      this.data = structuredClone(this.defaults);
    }
    return this.data;
  }

  get() {
    return structuredClone(this._load());
  }

  set(next) {
    this.data = structuredClone(next);
    this._flush();
    return this.get();
  }

  update(fn) {
    const current = this._load();
    const next = fn(structuredClone(current));
    this.data = next === undefined ? current : next;
    this._flush();
    return this.get();
  }

  reset() {
    this.data = structuredClone(this.defaults);
    this._flush();
    return this.get();
  }

  _flush() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }
}

module.exports = { JsonStore };

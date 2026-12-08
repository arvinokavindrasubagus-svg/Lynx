'use strict';

const path = require('node:path');
const crypto = require('node:crypto');
const { app } = require('electron');
const { JsonStore } = require('../lib/store');

const MAX_EVENTS = 120;

class Activity {
  constructor() {
    this.store = new JsonStore(path.join(app.getPath('userData'), 'activity.json'), {
      events: [],
    });
  }

  list(limit = 40) {
    const { events } = this.store.get();
    return events.slice(0, Math.max(1, Math.min(MAX_EVENTS, limit)));
  }

  add(kind, text, meta = {}) {
    const event = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      kind,
      text,
      meta,
    };
    this.store.update((current) => {
      current.events.unshift(event);
      current.events = current.events.slice(0, MAX_EVENTS);
      return current;
    });
    return event;
  }

  clear() {
    this.store.set({ events: [] });
  }
}

module.exports = { Activity };

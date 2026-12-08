const PATHS = {
  grid: '<rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/>',
  flag: '<path d="M4 2v12"/><path d="M4 3h6.5l2 2H14l-1.8 3L14 11H4"/>',
  sparkles: '<path d="M8 2l1.2 3.2L12.5 6.5 9.2 7.8 8 11 6.8 7.8 3.5 6.5 6.8 5.2z"/><path d="M12.5 10.5l.6 1.5 1.4.5-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.5z"/>',
  chip: '<rect x="4.5" y="4.5" width="7" height="7" rx="1.5"/><path d="M6.5 2v2M9.5 2v2M6.5 12v2M9.5 12v2M2 6.5h2M2 9.5h2M12 6.5h2M12 9.5h2"/>',
  puzzle: '<path d="M6.2 2.8a1.6 1.6 0 013.2 0c0 .5.4.7.8.7h1.3c.4 0 .7.3.7.7v1.3c0 .4.2.8.7.8a1.6 1.6 0 010 3.2c-.5 0-.7.4-.7.8v1.3c0 .4-.3.7-.7.7H10c-.4 0-.8-.2-.8-.7a1.6 1.6 0 00-3.2 0c0 .5-.4.7-.8.7H3.9a.7.7 0 01-.7-.7v-1.3c0-.4.2-.8.7-.8a1.6 1.6 0 000-3.2c-.5 0-.7-.4-.7-.8V4.2c0-.4.3-.7.7-.7h1.3c.4 0 .8-.2.8-.7z"/>',
  sliders: '<path d="M3 5h10M3 11h10"/><circle cx="6" cy="5" r="1.6"/><circle cx="10" cy="11" r="1.6"/>',
  power: '<path d="M8 2v6"/><path d="M4.5 4.2a5 5 0 106.9 0"/>',
  refresh: '<path d="M13.5 8a5.5 5.5 0 11-1.6-3.9"/><path d="M13.5 2v3.2h-3.2"/>',
  download: '<path d="M8 2.5v7.2"/><path d="M5.4 7.3L8 10l2.6-2.7"/><path d="M2.8 11.5v1.2c0 .5.4.8.8.8h8.8c.4 0 .8-.3.8-.8v-1.2"/>',
  upload: '<path d="M8 10.5V3.3"/><path d="M5.4 5.6L8 3l2.6 2.6"/><path d="M2.8 11.5v1.2c0 .5.4.8.8.8h8.8c.4 0 .8-.3.8-.8v-1.2"/>',
  trash: '<path d="M2.8 4.5h10.4"/><path d="M6 4.5V3.2c0-.4.3-.7.7-.7h2.6c.4 0 .7.3.7.7v1.3"/><path d="M4.2 4.5l.5 8.3c0 .4.4.7.8.7h5c.4 0 .8-.3.8-.7l.5-8.3"/>',
  plus: '<path d="M8 3.2v9.6M3.2 8h9.6"/>',
  search: '<circle cx="7.2" cy="7.2" r="4.2"/><path d="M10.4 10.4L14 14"/>',
  check: '<path d="M3.2 8.4l3 3 6.6-6.8"/>',
  x: '<path d="M4 4l8 8M12 4l-8 8"/>',
  alert: '<path d="M8 5.5v3.2"/><path d="M8 11.2v.3"/><path d="M8 2.2L14.2 13H1.8z"/>',
  info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.2v4"/><path d="M8 5.2v.2"/>',
  clock: '<circle cx="8" cy="8" r="6"/><path d="M8 4.6V8l2.2 1.4"/>',
  shield: '<path d="M8 2l5 2v3.6c0 3-2 5.4-5 6.4-3-1-5-3.4-5-6.4V4z"/><path d="M6 8l1.4 1.4L10.4 6"/>',
  star: '<path d="M8 2.4l1.7 3.5 3.8.5-2.8 2.7.7 3.8L8 11.1 4.6 12.9l.7-3.8L2.5 6.4l3.8-.5z"/>',
  external: '<path d="M9.5 2.8H13v3.5"/><path d="M13 2.8L7.4 8.4"/><path d="M11.6 9.4v3.2c0 .4-.3.7-.7.7H3.5c-.4 0-.7-.3-.7-.7V5.1c0-.4.3-.7.7-.7H7"/>',
  monitor: '<rect x="2" y="3" width="12" height="8" rx="1.4"/><path d="M6 13.4h4M8 11v2.4"/>',
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  minimize: '<path d="M3.5 8h9"/>',
  maximize: '<rect x="3.5" y="3.5" width="9" height="9" rx="1.2"/>',
  chevron: '<path d="M6 4l4 4-4 4"/>',
  dot: '<circle cx="8" cy="8" r="3"/>',
  save: '<path d="M3 3h8l3 3v7.2c0 .4-.3.8-.8.8H3.8c-.5 0-.8-.4-.8-.8z"/><path d="M5.4 3v3.4h5V3"/><path d="M5.4 13V9.2h5.2V13"/>',
  palette: '<path d="M8 2.2a5.8 5.8 0 000 11.6c.9 0 1.2-.7 1.2-1.3 0-.7-.5-1.1-.5-1.7 0-.6.5-1 1.1-1h1.4c1.5 0 2.6-1.1 2.6-2.6C13.8 4.4 11.3 2.2 8 2.2z"/><circle cx="5.6" cy="6" r=".8"/><circle cx="8" cy="4.8" r=".8"/><circle cx="10.4" cy="6" r=".8"/>',
  layers: '<path d="M8 2.2l5.6 3L8 8.4 2.4 5.2z"/><path d="M2.4 8.6L8 11.8l5.6-3.2"/><path d="M2.4 11.6L8 14.8l5.6-3.2"/>',
  play: '<path d="M5.2 3.4l6.4 4.6-6.4 4.6z"/>',
  lock: '<rect x="3.4" y="7" width="9.2" height="6.4" rx="1.4"/><path d="M5.6 7V5.2a2.4 2.4 0 014.8 0V7"/>',
  key: '<circle cx="5.4" cy="8" r="2.6"/><path d="M8 8h6"/><path d="M11.5 8v2.2M13 8v1.6"/>',
  cpu: '<rect x="4" y="4" width="8" height="8" rx="1.6"/><path d="M6.6 2v2M9.4 2v2M6.6 12v2M9.4 12v2M2 6.6h2M2 9.4h2M12 6.6h2M12 9.4h2"/>',
};

export function icon(name, size = 16, stroke = 1.4) {
  const path = PATHS[name];
  if (!path) return '';
  return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

export const iconNames = Object.keys(PATHS);

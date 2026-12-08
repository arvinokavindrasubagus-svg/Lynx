'use strict';

/**
 * Regenerates the raster brand assets from src/renderer/assets/logo.svg.
 *
 * Produces:
 *   src/renderer/assets/icon.png  — 256px window icon
 *   build/icon.ico                — multi-size Windows executable icon
 */
const fs = require('node:fs');
const path = require('node:path');
const { Resvg } = require('@resvg/resvg-js');

const root = path.join(__dirname, '..');
const logo = fs.readFileSync(path.join(root, 'src', 'renderer', 'assets', 'logo.svg'));
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

const render = (size) =>
  new Resvg(logo, { fitTo: { mode: 'width', value: size } }).render().asPng();

const icon = render(256);
fs.writeFileSync(path.join(root, 'src', 'renderer', 'assets', 'icon.png'), icon);

const images = ICO_SIZES.map((size) => ({ size, data: render(size) }));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);

const entries = [];
let offset = 6 + 16 * images.length;
for (const { size, data } of images) {
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size >= 256 ? 0 : size, 0);
  entry.writeUInt8(size >= 256 ? 0 : size, 1);
  entry.writeUInt8(0, 2);
  entry.writeUInt8(0, 3);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(data.length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += data.length;
  entries.push(entry);
}

fs.mkdirSync(path.join(root, 'build'), { recursive: true });
fs.writeFileSync(
  path.join(root, 'build', 'icon.ico'),
  Buffer.concat([header, ...entries, ...images.map((image) => image.data)]),
);

console.log(`Brand assets regenerated: icon.png (256px), icon.ico (${ICO_SIZES.join(', ')}px).`);

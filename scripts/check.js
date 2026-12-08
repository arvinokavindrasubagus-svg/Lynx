'use strict';

/**
 * Cross-platform syntax check for every JavaScript file in the repository.
 * The main process is CommonJS; the renderer is ES modules. Both are checked
 * without executing anything.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');

function collect(dir) {
  const absolute = path.join(root, dir);
  const out = [];
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collect(rel));
    else if (entry.isFile() && entry.name.endsWith('.js')) out.push(rel);
  }
  return out;
}

const cjsFiles = ['src/main', 'src/preload', 'scripts'].flatMap(collect);
const esmFiles = collect(path.join('src', 'renderer', 'js'));
const failures = [];

for (const rel of cjsFiles) {
  const result = spawnSync(process.execPath, ['--check', path.join(root, rel)], {
    encoding: 'utf8',
  });
  if (result.status !== 0) failures.push({ rel, output: result.stderr || result.stdout });
}

for (const rel of esmFiles) {
  const result = spawnSync(process.execPath, ['--input-type=module', '--check'], {
    input: fs.readFileSync(path.join(root, rel), 'utf8'),
    encoding: 'utf8',
  });
  if (result.status !== 0) failures.push({ rel, output: result.stderr || result.stdout });
}

if (failures.length) {
  for (const failure of failures) {
    console.error(`\n${failure.rel}\n${failure.output.trim()}`);
  }
  console.error(`\n${failures.length} file(s) failed the syntax check.`);
  process.exit(1);
}

console.log(`Syntax OK: ${cjsFiles.length} CommonJS files, ${esmFiles.length} ES modules.`);

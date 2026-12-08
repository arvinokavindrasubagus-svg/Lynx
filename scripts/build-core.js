'use strict';

/**
 * Builds the native core with CMake + Ninja.
 *
 * The compiler lives in MSYS2 UCRT64 on this machine, which npm scripts do not
 * inherit. If g++ is not already on PATH, add the usual MSYS2 locations so a
 * clean shell can still configure the project.
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const env = { ...process.env };

const hasCompiler = () => {
  const probe = spawnSync('g++', ['--version'], { env, stdio: 'ignore', shell: true });
  return probe.status === 0;
};

if (!hasCompiler()) {
  const candidates = [
    process.env.MSYS2_ROOT && path.join(process.env.MSYS2_ROOT, 'ucrt64', 'bin'),
    'C:\\msys64\\ucrt64\\bin',
    'C:\\msys64\\mingw64\\bin',
  ].filter(Boolean);

  const found = candidates.find((dir) => fs.existsSync(path.join(dir, 'g++.exe')));
  if (!found) {
    console.error(
      'No C++ compiler found. Install MSYS2 UCRT64 (g++, cmake, ninja), or add g++ to PATH.',
    );
    process.exit(1);
  }
  env.PATH = `${found}${path.delimiter}${env.PATH || ''}`;
  console.log(`Using compiler from ${found}`);
}

const run = (command, args) => {
  const result = spawnSync(command, args, { cwd: root, env, stdio: 'inherit', shell: true });
  if (result.error) {
    console.error(`Could not run ${command}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
};

run('cmake', ['-S', 'native', '-B', 'native/build', '-G', 'Ninja', '-DCMAKE_BUILD_TYPE=Release']);
run('cmake', ['--build', 'native/build']);

const exe = path.join(root, 'native', 'bin', 'lynx-core.exe');
if (!fs.existsSync(exe)) {
  console.error('Build finished without producing native/bin/lynx-core.exe.');
  process.exit(1);
}
console.log(`Built ${exe} (${(fs.statSync(exe).size / 1024 / 1024).toFixed(1)} MB)`);

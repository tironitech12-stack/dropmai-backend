// Production start: run the compiled build when it exists (low memory).
// `nest start` recompiles TypeScript at boot and runs out of memory on small instances.
const fs = require('fs');
const { spawnSync } = require('child_process');
const path = require('path');

const compiled = path.join(__dirname, '..', 'dist', 'main.js');
const cmd = fs.existsSync(compiled)
  ? [process.execPath, [compiled]]
  : [process.platform === 'win32' ? 'npx.cmd' : 'npx', ['nest', 'start']];
const res = spawnSync(cmd[0], cmd[1], { stdio: 'inherit' });
process.exit(res.status ?? 1);

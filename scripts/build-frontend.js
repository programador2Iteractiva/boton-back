const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const rootDir = process.cwd();
const frontendDir = path.resolve(rootDir, 'frontend');
const frontendPackagePath = path.join(frontendDir, 'package.json');
const distIndexPath = path.resolve(rootDir, 'dist', 'index.html');

if (fs.existsSync(frontendPackagePath)) {
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(npmCmd, ['run', 'build', '--prefix', frontendDir], {
    stdio: 'inherit',
    env: process.env,
  });

  if (result.error) {
    console.error('[build:frontend] Error ejecutando build del frontend:', result.error.message);
    process.exit(1);
  }

  process.exit(result.status ?? 1);
}

if (fs.existsSync(distIndexPath)) {
  console.log('[build:frontend] No existe frontend/package.json. Usando build existente en dist/.');
  process.exit(0);
}

console.warn('[build:frontend] No se encontró frontend/ ni dist/index.html. El backend iniciará sin frontend estático.');
process.exit(0);

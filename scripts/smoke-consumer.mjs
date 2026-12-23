import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const temporary = mkdtempSync(join(root, '.sdk-smoke-'));
const packs = join(temporary, 'packs');
const consumer = join(temporary, 'consumer');
const npmCli = process.env.npm_execpath;
if (!npmCli) throw new Error('Run the consumer smoke test using npm run test:consumer');

function run(command, args, cwd = root) {
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell: false,
    env: { ...process.env, npm_config_audit: 'false', npm_config_fund: 'false' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args[0]} failed with exit ${result.status}`);
}

try {
  mkdirSync(packs, { recursive: true });
  mkdirSync(consumer, { recursive: true });
  run(process.execPath, [npmCli, 'pack', '--workspaces', '--pack-destination', packs, '--silent']);
  const archives = readdirSync(packs).filter(name => name.endsWith('.tgz')).sort();
  if (archives.length !== 8) throw new Error(`Expected 8 independent npm package archives, got ${archives.length}`);

  writeFileSync(join(consumer, 'package.json'), JSON.stringify({ name: 'open-inteligenceui-consumer-smoke', version: '0.0.0', type: 'module', private: true }, null, 2));
  copyFileSync(join(root, 'examples', 'consumer', 'index.mjs'), join(consumer, 'index.mjs'));
  run(process.execPath, [npmCli, 'install', '--ignore-scripts', '--no-save', ...archives.map(name => join(packs, name)), 'react@19.3.1', 'react-dom@19.3.1'], consumer);

  for (const name of ['core', 'parser', 'compiler', 'runtime', 'streaming', 'react', 'components', 'providers']) {
    const manifest = JSON.parse(readFileSync(join(consumer, 'node_modules', '@open-inteligenceui', name, 'package.json'), 'utf8'));
    if (!manifest.exports?.['.'] || manifest.name !== `@open-inteligenceui/${name}`) {
      throw new Error(`Invalid external package exports: ${name}`);
    }
  }
  run(process.execPath, ['index.mjs'], consumer);
} finally {
  // Only clean up a unique directory that we created beneath the checked-out workspace.
  const safeRoot = realpathSync(root) + sep;
  if (!realpathSync(temporary).startsWith(safeRoot)) throw new Error('Refusing to clean up a path outside the workspace');
  rmSync(temporary, { recursive: true, force: true });
}

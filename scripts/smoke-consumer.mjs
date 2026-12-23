import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// A sibling under the repository can silently resolve undeclared dependencies
// from the workspace node_modules. Exercise both consumers outside the source tree.
const temporary = mkdtempSync(join(tmpdir(), 'open-inteligenceui-smoke-'));
const packs = join(temporary, 'packs');
const consumer = join(temporary, 'consumer');
const headless = join(temporary, 'headless');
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
  mkdirSync(headless, { recursive: true });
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

  // Install ONLY the five headless archives: a React dependency must be impossible
  // to resolve when the consumer is outside this repo's ancestor directories.
  const headlessNames = ['core', 'parser', 'compiler', 'runtime', 'streaming'];
  const headlessPacks = headlessNames.map(name => {
    const matches = archives.filter(archive => archive.startsWith(`open-inteligenceui-${name}-`));
    if (matches.length !== 1) throw new Error(`Expected exactly one packed ${name} archive`);
    return join(packs, matches[0]);
  });
  writeFileSync(join(headless, 'package.json'), JSON.stringify({ name: 'headless-consumer-smoke', version: '0.0.0', type: 'module', private: true }, null, 2));
  writeFileSync(join(headless, 'index.mjs'), `
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { compileDocument, OpenUIRuntime, parseExpression, evaluateExpression, runRegionStream, PROTOCOL_VERSION } from '@open-inteligenceui/core';
const require = createRequire(import.meta.url);
assert.throws(() => require.resolve('react'), { code: 'MODULE_NOT_FOUND' });
assert.equal(evaluateExpression(parseExpression('2 + 3'), {}), 5);
const compiled = compileDocument('<Text>Headless</Text>', { components: { Text: { props: [] } } });
assert.equal(compiled.status, 'complete');
const runtime = new OpenUIRuntime();
assert.equal(runtime.apply(compiled.instructions).length, 1);
const region = Symbol('packed-consumer');
const regionSource = (async function* () {
  yield { version: PROTOCOL_VERSION, seq: 1, op: 'replace', source: '<Text key="headless">Start</Text>' };
  yield { version: PROTOCOL_VERSION, seq: 2, op: 'patch', key: 'headless', source: '<Text key="headless">Updated</Text>' };
  yield { version: PROTOCOL_VERSION, seq: 3, op: 'remove', key: 'headless' };
})();
const regionResult = await runRegionStream({ source: regionSource, runtime, owner: region, components: { Text: { props: ['key'] } } });
assert.equal(regionResult.frames, 3);
assert.equal(runtime.tree.length, 1);
console.log('Isolated headless consumer passed with no React installed');
`);
  run(process.execPath, [npmCli, 'install', '--ignore-scripts', '--offline', '--no-save', ...headlessPacks], headless);
  run(process.execPath, ['index.mjs'], headless);
} finally {
  // Only clean up the unique directory we created immediately beneath OS temp.
  if (!temporary.startsWith(join(tmpdir(), 'open-inteligenceui-smoke-')) || realpathSync(dirname(temporary)) !== realpathSync(tmpdir())) {
    throw new Error('Refusing to clean up an unexpected smoke-test directory');
  }
  rmSync(temporary, { recursive: true, force: true });
}

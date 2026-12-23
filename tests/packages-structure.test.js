import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const packages = ['core', 'parser', 'compiler', 'runtime', 'streaming', 'react', 'components', 'providers'];

test('all SDK packages are independent publishable ESM modules named for Open_InteligenceUI', () => {
  for (const item of packages) {
    const manifest = JSON.parse(readFileSync(`packages/${item}/package.json`, 'utf8'));
    assert.equal(manifest.name, `@open-inteligenceui/${item}`);
    assert.equal(manifest.version, '0.1.0-alpha.1');
    assert.equal(manifest.type, 'module');
    assert.equal(manifest.license, 'MIT');
    assert.ok(manifest.exports['.'].import.endsWith('.js'));
    assert.ok(manifest.exports['.'].types.endsWith('.d.ts'));
    assert.equal(manifest.private, undefined, `${item} must not inherit the private root's publishing restriction`);
    assert.match(readFileSync(`packages/${item}/LICENSE`, 'utf8'), /MIT License/);
  }
});

test('the headless core does not require React, AI providers, or the playground', () => {
  const manifest = JSON.parse(readFileSync('packages/core/package.json', 'utf8'));
  for (const field of ['dependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const name of Object.keys(manifest[field] ?? {})) {
      assert.doesNotMatch(name, /react|providers|playground|vite|next/i);
    }
  }
  const root = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.equal(root.private, true);
  assert.deepEqual(root.workspaces, ['packages/*']);
});

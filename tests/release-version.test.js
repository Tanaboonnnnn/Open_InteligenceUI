import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { assertPackageVersions } from '../scripts/verify-release.mjs';

const version = JSON.parse(readFileSync(resolve('package.json'), 'utf8')).version;

test('release verifier accepts exact root and all workspace package versions', () => {
  const packages = assertPackageVersions(`v${version}`, resolve('.'));
  assert.equal(packages.length, 8);
  assert.ok(packages.every(pkg => pkg.version === version));
});

test('release verifier rejects mismatched and malformed tags', () => {
  assert.throws(() => assertPackageVersions('v99.9.9', resolve('.')), /version mismatch/);
  assert.throws(() => assertPackageVersions('v1.2.3-beta+tag', resolve('.')), /Invalid version/);
});

import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const sha256 = file => createHash('sha256').update(readFileSync(file)).digest('hex');

/** A draft cannot claim a different version than the files it packages. */
export function assertPackageVersions(tag, cwd = root) {
  if (!/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(tag)) throw new Error(`Invalid version tag: ${tag}`);
  const requested = tag.slice(1);
  const rootManifest = readJson(join(cwd, 'package.json'));
  if (rootManifest.version !== requested) throw new Error(`Root version mismatch: requested ${requested}, found ${rootManifest.version}`);
  const packages = readdirSync(join(cwd, 'packages'), { withFileTypes: true })
    .filter(item => item.isDirectory())
    .map(item => readJson(join(cwd, 'packages', item.name, 'package.json')))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (packages.length !== 8 || new Set(packages.map(pkg => pkg.name)).size !== 8) throw new Error('Expected eight unique SDK workspaces');
  for (const pkg of packages) {
    if (pkg.version !== requested) throw new Error(`Workspace version mismatch: ${pkg.name} is ${pkg.version}, requested ${requested}`);
    if (!pkg.name.startsWith('@open-inteligenceui/')) throw new Error(`Unexpected SDK package: ${pkg.name}`);
    for (const [dependency, version] of Object.entries(pkg.dependencies ?? {})) {
      if (dependency.startsWith('@open-inteligenceui/') && version !== requested) {
        throw new Error(`Internal dependency version mismatch: ${pkg.name} -> ${dependency}@${version}`);
      }
    }
  }
  return packages.map(({ name, version }) => ({ name, version }));
}

/** Verify packed manifests as well as source versions, then produce an auditable manifest. */
export function createReleaseManifest(tag, commit, cwd = root) {
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('Expected the 40-character build commit SHA');
  const packages = assertPackageVersions(tag, cwd);
  const packDir = join(cwd, 'release', 'packages');
  const packedFiles = readdirSync(packDir).filter(name => name.endsWith('.tgz'));
  if (packedFiles.length !== packages.length) throw new Error(`Expected ${packages.length} packed archives; got ${packedFiles.length}`);
  const packed = packages.map(pkg => {
    const filename = `${pkg.name.slice(1).replace('/', '-')}-${pkg.version}.tgz`;
    if (!packedFiles.includes(filename)) throw new Error(`Packed archive missing: ${filename}`);
    const archive = join(packDir, filename);
    const tar = spawnSync('tar', ['-xOzf', archive, 'package/package.json'], { encoding: 'utf8', cwd });
    if (tar.status !== 0) throw new Error(`Cannot inspect ${filename}: ${tar.stderr || tar.error?.message}`);
    const packedManifest = JSON.parse(tar.stdout);
    if (packedManifest.version !== pkg.version || packedManifest.name !== pkg.name) throw new Error(`Packed manifest mismatch: ${filename}`);
    return { ...pkg, file: filename, sha256: sha256(archive) };
  });
  const artifacts = [
    `open_inteligenceui-source-${tag}.tar.gz`,
    `open_inteligenceui-sdk-packages-${tag}.tar.gz`,
    `open_inteligenceui-playground-${tag}.tar.gz`,
  ].map(filename => ({ file: filename, sha256: sha256(join(cwd, 'release', filename)) }));
  const manifest = { schemaVersion: 1, tag, version: tag.slice(1), commit, packages: packed, artifacts };
  writeFileSync(join(cwd, 'release', 'MANIFEST.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [tag, commit] = process.argv.slice(2);
  createReleaseManifest(tag, commit);
  console.log(`Release integrity verified: ${tag} at ${commit} (8 package archives, 3 artifacts)`);
}

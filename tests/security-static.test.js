import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

async function sourceFiles(directory) {
  const output = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) output.push(...await sourceFiles(target));
    else if (/\.(?:js|jsx|ts|tsx)$/.test(entry.name)) output.push(target);
  }
  return output;
}

test('core packages do not use dynamic JavaScript execution or HTML injection sinks', async () => {
  const files = await sourceFiles('packages');
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    assert.doesNotMatch(source, /\beval\s*\(/, `${file} must not call eval`);
    assert.doesNotMatch(source, /\bnew\s+Function\s*\(/, `${file} must not construct Function`);
    assert.doesNotMatch(source, /(?:innerHTML|outerHTML|dangerouslySetInnerHTML)/, `${file} must not use raw HTML sinks`);
  }
});

test('playground declares a restrictive Content Security Policy without unsafe-eval', async () => {
  const html = await readFile('apps/playground/index.html', 'utf8');
  const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/i)?.[1];
  assert.ok(policy, 'CSP meta policy must exist');
  assert.match(policy, /default-src 'self'/);
  assert.match(policy, /script-src 'self'/);
  assert.match(policy, /object-src 'none'/);
  assert.doesNotMatch(policy, /unsafe-eval|https:/);
});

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

// A denied property name is not a sink invocation. Mask only the exact
// guard condition and the corresponding adversarial test enumeration, never
// arbitrary references or an entire source file.
const reservedGuard = "if (['__proto__', 'prototype', 'constructor', 'dangerouslySetInnerHTML', 'ref'].includes(name) || /^on[A-Z]/.test(name))";
const deniedMentions = new Map([
  ['packages/compiler/src/index.js', reservedGuard],
  ['packages/react/src/index.js', reservedGuard],
  ['packages/compiler/test/compiler.test.js', "for (const prop of ['__proto__', 'constructor', 'prototype', 'dangerouslySetInnerHTML', 'ref', 'onClick'])"],
  ['packages/react/test/react.test.js', "for (const name of ['dangerouslySetInnerHTML', 'ref', 'onClick', '__proto__'])"],
]);
function maskDenialOnly(file, source) {
  const exact = deniedMentions.get(file.split(path.sep).join('/'));
  return exact ? source.replace(exact, exact.replace('dangerouslySetInnerHTML', '[reserved raw HTML property]')) : source;
}

test('raw HTML static guard allows only the literal denial occurrence, not additional sinks', () => {
  const source = reservedGuard + " props.dangerouslySetInnerHTML = value;";
  assert.match(maskDenialOnly('packages/react/src/index.js', source), /dangerouslySetInnerHTML/);
});

test('core packages do not use dynamic JavaScript execution or HTML injection sinks', async () => {
  const files = await sourceFiles('packages');
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    assert.doesNotMatch(source, /\beval\s*\(/, `${file} must not call eval`);
    assert.doesNotMatch(source, /\bnew\s+Function\s*\(/, `${file} must not construct Function`);
    assert.doesNotMatch(maskDenialOnly(file, source), /(?:innerHTML|outerHTML|dangerouslySetInnerHTML)/, `${file} must not use raw HTML sinks`);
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

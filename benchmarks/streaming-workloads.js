// Local microbenchmarks, not performance gates. Run from repository root:
// node benchmarks/streaming-workloads.js
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import { parseDocument, compileDocument, OpenUIRuntime, IncrementalTreeParser, runUIStream } from '../packages/core/src/index.js';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createReactRenderer } from '../packages/react/src/entry.js';

const samples = 10;
const components = { Text: { props: ['key', 'value'] }, Box: { props: [] } };
const sorted = values => [...values].sort((a, b) => a - b);
function statistics(values) {
  const s = sorted(values);
  const middle = Math.floor(s.length / 2);
  return { samples: s.length, medianMs: s.length % 2 ? s[middle] : (s[middle - 1] + s[middle]) / 2,
    p95Ms: s[Math.ceil(s.length * 0.95) - 1] };
}
const text = i => `<Text key="x${i}" value="value-${i}" />`;
const flat = Array.from({ length: 250 }, (_, i) => text(i)).join('');
const deep = '<Box>'.repeat(48) + Array.from({ length: 100 }, (_, i) => text(i)).join('') + '</Box>'.repeat(48);

function deepWork() {
  const start = performance.now();
  const parsed = parseDocument(deep);
  const compiled = compileDocument(deep, { components });
  const runtime = new OpenUIRuntime();
  runtime.apply(compiled.instructions);
  if (parsed.status !== 'complete' || runtime.tree.length !== 1) throw Error('deep workload failed');
  return { total: performance.now() - start };
}
function patchWork() {
  const runtime = new OpenUIRuntime(), owner = Symbol('benchmark');
  runtime.applyRegion(owner, compileDocument(flat, { components }).instructions);
  runtime.setRegionState(owner, 'x0', 'count', 7);
  const times = [];
  const start = performance.now();
  for (let i = 0; i < 50; i++) {
    const compiled = compileDocument(`<Text key="x${i}" value="updated-${i}" />`, { components });
    const before = performance.now();
    runtime.patchRegion(owner, `x${i}`, compiled.instructions[0]);
    times.push(performance.now() - before);
  }
  if (runtime.tree.length !== 250 || runtime.getRegionState(owner, 'x0', 'count') !== 7) throw Error('patch workload failed');
  return { total: performance.now() - start, perUpdate: times };
}
function previewWork() {
  const parser = new IncrementalTreeParser();
  const times = [];
  const start = performance.now();
  parser.push('<Box>');
  for (let i = 0; i < 500; i++) {
    const before = performance.now();
    parser.push(text(i));
    times.push(performance.now() - before);
  }
  parser.push('</Box>');
  const result = parser.finish();
  if (result.nodes[0].children.length !== 500) throw Error('preview workload failed');
  return { total: performance.now() - start, perUpdate: times };
}
async function rawWork() {
  const runtime = new OpenUIRuntime();
  async function* source() { for (let i = 0; i < 100; i++) yield text(i); }
  const start = performance.now();
  const result = await runUIStream({ source: source(), runtime, components });
  if (runtime.tree.length !== 100 || result.updates !== 100) throw Error('raw workload failed');
  return { total: performance.now() - start };
}
function ssrWork() {
  const compiled = compileDocument(flat, { components });
  const renderer = createReactRenderer({ React, components: { Text: ({ value }) => React.createElement('span', null, value) } });
  const start = performance.now();
  const html = renderToStaticMarkup(React.createElement(React.Fragment, null, ...renderer.render(compiled.instructions)));
  if (!html.includes('value-249')) throw Error('SSR workload failed');
  return { total: performance.now() - start };
}
const cases = [];
for (const [name, run] of [
  ['48 nested wrappers + 100 leaves, parse/compile/apply', deepWork],
  ['250 keyed nodes + 50 region patches', patchWork],
  ['500 child-node partial previews', previewWork],
  ['100 raw streaming top-level updates', rawWork],
  ['250 nodes React static server render', ssrWork],
]) {
  await run(); await run();
  const totals = [], operations = [];
  for (let i = 0; i < samples; i++) {
    const result = await run();
    totals.push(result.total); operations.push(...(result.perUpdate ?? []));
  }
  const row = { name, total: statistics(totals) };
  if (operations.length) row.perUpdate = statistics(operations);
  cases.push(row);
}
console.log(JSON.stringify({ node: process.version, platform: process.platform, arch: process.arch,
  cpu: os.cpus()[0]?.model, logicalCpus: os.cpus().length, warmups: 2, cases }, null, 2));

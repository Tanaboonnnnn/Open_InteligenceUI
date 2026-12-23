// Reproducible microbenchmark for high-frequency, single-code-unit input.
// Run with node benchmarks/stream-framing.js. No network or timing gate.
import os from 'node:os';
import { IncrementalParser } from '../packages/streaming/src/index.js';

function run(size) {
  const source = '<Text>' + 'x'.repeat(size) + '</Text>';
  const start = performance.now();
  const parser = new IncrementalParser();
  let count = 0;
  for (let i = 0; i < source.length; i++) count += parser.push(source[i]).nodes.length;
  count += parser.finish().nodes.length;
  if (count !== 1) throw new Error('Expected exactly one completed frame');
  return performance.now() - start;
}

const samples = 10;
const cases = [1024, 4096, 8192].map(size => {
  run(size);
  run(size);
  const times = Array.from({ length: samples }, () => run(size)).sort((a, b) => a - b);
  return { size, samples, medianMs: (times[4] + times[5]) / 2, p95Ms: times[Math.ceil(times.length * 0.95) - 1] };
});
console.log(JSON.stringify({ node: process.version, platform: process.platform, arch: process.arch,
  cpu: os.cpus()[0]?.model, logicalCpus: os.cpus().length, cases }, null, 2));

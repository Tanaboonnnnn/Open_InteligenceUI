import { performance } from 'node:perf_hooks';
import { parseDocument } from '../packages/parser/src/index.js';
import { compileDocument } from '../packages/compiler/src/index.js';
import { OpenUIRuntime } from '../packages/runtime/src/index.js';

const components = { Text: { props: ['value'] } };
const rounds = Number(process.env.BENCH_ROUNDS ?? 30);
const sizes = [10, 100, 1000];
const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))];
const report = { node: process.version, rounds, cases: [] };

for (const count of sizes) {
  const source = Array.from({ length: count }, (_, i) => `<Text value="item-${i}" />`).join('\n');
  const parseTimes = []; const compileTimes = []; const runtimeTimes = []; const heapBefore = process.memoryUsage().heapUsed;
  for (let i = 0; i < rounds; i++) {
    let start = performance.now();
    const parsed = parseDocument(source);
    parseTimes.push(performance.now() - start);
    start = performance.now();
    const compiled = compileDocument(source, { components });
    compileTimes.push(performance.now() - start);
    const runtime = new OpenUIRuntime();
    start = performance.now(); runtime.apply(compiled.instructions); runtimeTimes.push(performance.now() - start);
    if (parsed.nodes.filter(node => node.type === 'Component').length !== count || compiled.instructions.filter(node => node.op === 'component').length !== count) throw new Error(`Benchmark correctness check failed for ${count} nodes`);
  }
  report.cases.push({
    nodes: count,
    parseMs: { median: percentile(parseTimes, 0.5), p95: percentile(parseTimes, 0.95) },
    compileMs: { median: percentile(compileTimes, 0.5), p95: percentile(compileTimes, 0.95) },
    runtimeApplyMs: { median: percentile(runtimeTimes, 0.5), p95: percentile(runtimeTimes, 0.95) },
    heapDeltaBytes: process.memoryUsage().heapUsed - heapBefore,
  });
}

console.log(JSON.stringify(report, null, 2));

# Initial Performance Baseline

This is a local microbenchmark, not a cross-machine performance claim.

## Environment and method

- Runtime: Node.js v24.14.0
- OS: Windows (local developer workstation)
- Rounds: 30 per size
- Workload: flat JSX-like `<Text value="..." />` nodes; parse, compile, and runtime apply measured separately.
- Sizes: 10, 100, and 1,000 component nodes.
- Statistics: median and p95 of 30 observations; heap delta is process heap difference over the case, not per-operation allocation.

## Results

| Components | Parse median / p95 (ms) | Compile median / p95 (ms) | Runtime apply median / p95 (ms) | Heap delta (bytes) |
|---:|---:|---:|---:|---:|
| 10 | 0.095 / 0.179 | 0.184 / 1.085 | 0.029 / 0.099 | 278,704 |
| 100 | 0.431 / 0.901 | 0.731 / 1.460 | 0.114 / 0.833 | 1,802,592 |
| 1,000 | 3.450 / 6.608 | 6.092 / 9.172 | 1.259 / 3.292 | 7,879,400 |

## Interpretation

The first profiling pass found source-position calculation repeatedly slicing and splitting the document for every node. Precomputing line-start offsets and using binary search reduced the measured 1,000-node parse median from about 89 ms to 3.3 ms in successive local runs. Treat this as a local before/after observation, not a portable performance guarantee. Heap delta is GC-sensitive and can be negative. The benchmark does not cover Markdown, nested trees, browser React rendering, streaming patch churn, or concurrent sessions.

Reproduce with `npm run benchmark`. Results vary with CPU, OS, runtime version, power mode, and background load.

## Incremental framing microbenchmark (2026-12-23)

Comparison against `dfc27aeacb6c720f029307e6e817fb12a14da1e2` on the same Linux x64 cloud VM, Node v24.24.0, AMD EPYC 9V74, 9 visible logical CPUs. Each case feeds one UTF-16 code unit per push into a single `<Text>...</Text>` frame, asserts exactly one completed node, warms up twice, then times 10 rounds. Timing includes framing, UTF-8 accounting, final parsing, and the push calls.

| Payload code units | Before median / p95 (ms) | After median / p95 (ms) |
|---:|---:|---:|
| 1,024 | 6.252 / 16.805 | 1.174 / 3.414 |
| 4,096 | 40.691 / 52.596 | 4.329 / 6.675 |
| 8,192 | 152.403 / 185.619 | 8.462 / 13.504 |

The scanner retains its cursor, lexical state, and nesting stack; it also avoids re-encoding the entire pending prefix on every push. This local 8,192-unit case improved about 18x in median latency. It is not a whole-application latency, memory, browser, or universal scaling claim. Completed frames still require full document parsing, and JavaScript string handling has its own costs. Reproduce with `node benchmarks/stream-framing.js`; no performance pass/fail threshold is enforced.

## Nested, interactive patch and preview workloads (2026-12-24)

Run `node benchmarks/streaming-workloads.js` from the repository root. Linux
x64 cloud VM, Node v24.24.0, AMD EPYC 9V74, 9 visible logical CPUs; two warmups
and ten measured rounds per workload. These are local microbenchmarks, not
browser or cross-machine latency claims. There is no timing-based pass/fail
gate. With ten rounds, the nearest-rank p95 is the largest observation.

| Workload | Total median / p95 (ms) | Per update median / p95 (ms) |
|---|---:|---:|
| 48 nested wrappers + 100 leaves, parse/compile/apply | 1.208 / 4.325 | — |
| 250 keyed nodes + 50 region patches (state checked) | 15.549 / 23.265 | 0.207 / 0.788 (500 samples) |
| 500 child-node partial preview pushes | 8.799 / 31.020 | 0.007 / 0.059 (5,000 samples) |
| 100 raw streaming top-level updates | 5.611 / 17.376 | — |
| 250 nodes React static server render | 5.259 / 7.248 | — |

The nested preview workload measures parser snapshots, not mounted DOM
rendering. The React case measures static server rendering, not client
interaction or FPS. Actual Chromium performance, long-duration memory use,
and Markdown/MDX workloads remain unmeasured; the protocol is not a full
Markdown/MDX engine.

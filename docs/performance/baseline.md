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

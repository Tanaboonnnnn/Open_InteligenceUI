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
| 10 | 0.116 / 0.997 | 0.162 / 0.998 | 0.031 / 0.102 | 472,512 |
| 100 | 1.908 / 2.820 | 2.341 / 3.373 | 0.139 / 0.527 | 3,536,288 |
| 1,000 | 89.012 / 127.783 | 85.478 / 116.957 | 1.275 / 2.341 | 18,568,344 |

## Interpretation

The 1,000-node parse and compile path is substantially slower than the smaller cases. This baseline is a reason to profile parser scanning and compiler allocation before claiming large-document performance. The benchmark does not cover Markdown, nested trees, browser React rendering, streaming patch churn, or concurrent sessions.

Reproduce with `npm run benchmark`. Results vary with CPU, OS, runtime version, power mode, and background load.

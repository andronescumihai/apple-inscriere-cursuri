# Rezultate test de încărcare

Mediu: {"date":"2026-12-09T09:16:18.975Z","node":"v24.21.0","platform":"darwin 25.6.0","cpu":"Apple M5 x10","memoryGb":24,"durationSeconds":15,"users":100}

| Variantă | Fază | Conexiuni | Throughput (req/s) | p50 (ms) | p95 (ms) | p99 (ms) | p95 listare (ms) | Erori | CPU mediu (%) | RSS max (MB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| baseline | nivel | 10 | 1567 | 6 | 10 | 13 | 9 | 0% | 113 | 228 |
| baseline | nivel | 50 | 1320 | 36 | 62 | 85 | 41 | 0% | 107 | 234 |
| baseline | nivel | 100 | 1109 | 80 | 181 | 236 | 87 | 0% | 108 | 245 |
| baseline | saturare | 200 | 967 | 173 | 466 | 592 | 183 | 0% | 110 | 273 |
| baseline | saturare | 400 | 861 | 368 | 1140 | 1412 | 384 | 0% | 109 | 379 |
| optimized | nivel | 10 | 2459 | 4 | 5 | 7 | 5 | 0% | 124 | 226 |
| optimized | nivel | 50 | 2189 | 20 | 46 | 61 | 22 | 0% | 117 | 234 |
| optimized | nivel | 100 | 1897 | 42 | 134 | 169 | 45 | 0% | 120 | 267 |
| optimized | saturare | 200 | 1758 | 81 | 334 | 401 | 85 | 0% | 121 | 314 |
| optimized | saturare | 400 | 1574 | 163 | 816 | 1002 | 170 | 0% | 122 | 416 |

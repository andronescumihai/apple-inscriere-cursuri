# Rezultate test de încărcare

Mediu: {"date":"2026-12-09T08:18:02.283Z","node":"v22.23.5","platform":"linux 6.18.44-fc-v1422","cpu":"Intel(R) Xeon(R) Processor @ 2.30GHz x2","memoryGb":8,"durationSeconds":15,"users":100}

| Variantă | Fază | Conexiuni | Throughput (req/s) | p50 (ms) | p95 (ms) | p99 (ms) | p95 listare (ms) | Erori | CPU mediu (%) | RSS max (MB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| baseline | nivel | 10 | 385 | 25 | 39 | 47 | 36 | 0% | 102 | 290 |
| baseline | nivel | 50 | 415 | 118 | 173 | 198 | 156 | 0% | 104 | 297 |
| baseline | nivel | 100 | 444 | 222 | 311 | 380 | 263 | 0% | 105 | 307 |
| baseline | saturare | 200 | 410 | 471 | 700 | 861 | 553 | 0% | 105 | 311 |
| baseline | saturare | 400 | 392 | 947 | 1420 | 1865 | 1096 | 0% | 105 | 340 |
| optimized | nivel | 10 | 535 | 18 | 29 | 38 | 27 | 0% | 104 | 284 |
| optimized | nivel | 50 | 579 | 84 | 128 | 151 | 114 | 0% | 107 | 307 |
| optimized | nivel | 100 | 535 | 179 | 278 | 343 | 232 | 0% | 108 | 316 |
| optimized | saturare | 200 | 491 | 382 | 655 | 884 | 529 | 0% | 108 | 331 |
| optimized | saturare | 400 | 448 | 820 | 1439 | 1867 | 949 | 0% | 109 | 362 |

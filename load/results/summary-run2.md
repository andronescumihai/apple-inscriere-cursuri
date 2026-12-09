# Rezultate test de încărcare

Mediu: {"date":"2026-12-09T08:24:23.555Z","node":"v22.23.5","platform":"linux 6.18.44-fc-v1422","cpu":"Intel(R) Xeon(R) Processor @ 2.30GHz x2","memoryGb":8,"durationSeconds":15,"users":100}

| Variantă | Fază | Conexiuni | Throughput (req/s) | p50 (ms) | p95 (ms) | p99 (ms) | p95 listare (ms) | Erori | CPU mediu (%) | RSS max (MB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| baseline | nivel | 10 | 432 | 22 | 36 | 44 | 34 | 0% | 101 | 278 |
| baseline | nivel | 50 | 372 | 132 | 193 | 217 | 170 | 0% | 104 | 290 |
| baseline | nivel | 100 | 316 | 313 | 429 | 506 | 367 | 0% | 105 | 311 |
| baseline | saturare | 200 | 291 | 662 | 967 | 1184 | 764 | 0% | 106 | 327 |
| baseline | saturare | 400 | 284 | 1331 | 1995 | 2414 | 1564 | 0% | 107 | 353 |
| optimized | nivel | 10 | 479 | 20 | 34 | 42 | 32 | 0% | 104 | 285 |
| optimized | nivel | 50 | 478 | 104 | 151 | 174 | 133 | 0% | 107 | 292 |
| optimized | nivel | 100 | 513 | 185 | 297 | 373 | 252 | 0% | 108 | 318 |
| optimized | saturare | 200 | 457 | 419 | 641 | 842 | 515 | 0% | 108 | 329 |
| optimized | saturare | 400 | 403 | 925 | 1491 | 2010 | 1080 | 0% | 109 | 362 |

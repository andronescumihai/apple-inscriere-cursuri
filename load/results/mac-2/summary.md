# Rezultate test de încărcare

Mediu: {"date":"2026-12-09T09:18:53.445Z","node":"v24.21.0","platform":"darwin 25.6.0","cpu":"Apple M5 x10","memoryGb":24,"durationSeconds":15,"users":100}

| Variantă | Fază | Conexiuni | Throughput (req/s) | p50 (ms) | p95 (ms) | p99 (ms) | p95 listare (ms) | Erori | CPU mediu (%) | RSS max (MB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| baseline | nivel | 10 | 1517 | 6 | 10 | 13 | 9 | 0% | 112 | 228 |
| baseline | nivel | 50 | 1295 | 37 | 62 | 86 | 42 | 0% | 106 | 233 |
| baseline | nivel | 100 | 1106 | 81 | 177 | 231 | 87 | 0% | 107 | 247 |
| baseline | saturare | 200 | 965 | 174 | 464 | 595 | 186 | 0% | 111 | 274 |
| baseline | saturare | 400 | 870 | 367 | 1125 | 1401 | 385 | 0% | 110 | 339 |
| optimized | nivel | 10 | 2449 | 4 | 6 | 7 | 5 | 0% | 124 | 227 |
| optimized | nivel | 50 | 2203 | 20 | 45 | 60 | 22 | 0% | 117 | 234 |
| optimized | nivel | 100 | 1926 | 41 | 132 | 166 | 44 | 0% | 121 | 269 |
| optimized | saturare | 200 | 1720 | 82 | 345 | 413 | 86 | 0% | 120 | 327 |
| optimized | saturare | 400 | 1584 | 162 | 815 | 989 | 169 | 0% | 122 | 418 |

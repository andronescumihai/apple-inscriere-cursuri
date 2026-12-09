# Rezultate test de încărcare

Mediu: {"date":"2026-12-09T09:21:28.062Z","node":"v24.21.0","platform":"darwin 25.6.0","cpu":"Apple M5 x10","memoryGb":24,"durationSeconds":15,"users":100}

| Variantă | Fază | Conexiuni | Throughput (req/s) | p50 (ms) | p95 (ms) | p99 (ms) | p95 listare (ms) | Erori | CPU mediu (%) | RSS max (MB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| baseline | nivel | 10 | 1519 | 6 | 10 | 13 | 9 | 0% | 112 | 228 |
| baseline | nivel | 50 | 1296 | 37 | 62 | 85 | 42 | 0% | 107 | 233 |
| baseline | nivel | 100 | 1104 | 81 | 178 | 231 | 87 | 0% | 107 | 247 |
| baseline | saturare | 200 | 964 | 174 | 465 | 599 | 185 | 0% | 111 | 273 |
| baseline | saturare | 400 | 864 | 371 | 1143 | 1425 | 392 | 0% | 110 | 305 |
| optimized | nivel | 10 | 2465 | 4 | 5 | 7 | 5 | 0% | 124 | 227 |
| optimized | nivel | 50 | 2204 | 20 | 45 | 60 | 22 | 0% | 117 | 234 |
| optimized | nivel | 100 | 1931 | 41 | 132 | 166 | 44 | 0% | 120 | 267 |
| optimized | saturare | 200 | 1724 | 82 | 346 | 415 | 86 | 0% | 122 | 308 |
| optimized | saturare | 400 | 1590 | 161 | 814 | 986 | 168 | 0% | 122 | 414 |

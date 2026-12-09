# Pachetul SCL: scalabilitate și capacitate

**Responsabil:** Andronescu Mihai Alexandru

## Cerința

Model explicit de trafic și de date, trei niveluri de sarcină și un experiment de saturare, plus o optimizare măsurabilă. Verificare: grafice p50/p95, throughput, erori, CPU și memorie, cu măsurători comparabile înainte și după.

## Ce am livrat

| Cerință | Unde |
|---|---|
| Model de date | seed determinist cu 10.000 de studenți, 300 de cursuri și ~14.000 de înscrieri (`server/src/seed.js`) |
| Model de trafic | 100 de utilizatori; 60% listare, 20% detaliu, 15% înscrierile mele, 5% înscriere (`load/load-test.js`) |
| Trei niveluri | 10, 50 și 100 de conexiuni simultane |
| Saturare | 200 și 400 de conexiuni; vârful de throughput e pe la 50 de conexiuni |
| Metrici | throughput, p50, p95, p99, p95 doar pentru listare, rata erorilor, CPU mediu și RSS maxim ale procesului server |
| Grafice | `load/results/chart.svg` și `load/results/chart-run2.svg` |
| Optimizare măsurată | indexuri + WAL, înainte și după, pe aceleași date, în aceeași sesiune ([ADR 002](../adr/002-scl-indexuri-si-wal.md)) |
| Estimare de capacitate și blocaj | [docs/capacity.md](../capacity.md) |

## Rezultat pe scurt

- Obiectivul temei (p95 listare sub 800 ms) e atins la 100 de conexiuni fără pauză: 232 ms în rularea 1 și 252 ms în rularea 2.
- Optimizarea crește throughput-ul în toate cele 10 comparații înainte/după (de exemplu, la 100 de conexiuni: 444 → 535 req/s în rularea 1 și 316 → 513 req/s în rularea 2).
- Blocajul rămas este CPU-ul firului JavaScript (Sequelize și 5 interogări pe cerere), nu baza de date.

## Reproducere

```bash
npm run load
```

Durează aproximativ 3 minute. Rezultatele ajung în `load/results/`. Rulați de cel puțin 3 ori pe același calculator și raportați mediana: între două rulări pe același mediu am văzut diferențe de până la ~30%.

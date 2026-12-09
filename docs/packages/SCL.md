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
| Grafice | `load/results/mac-1/chart.svg`, `mac-2/chart.svg`, `mac-3/chart.svg` (MacBook); `load/results/chart.svg`, `chart-run2.svg` (VM cloud) |
| Optimizare măsurată | indexuri + WAL, înainte și după, pe aceleași date, în aceeași sesiune ([ADR 002](../adr/002-scl-indexuri-si-wal.md)) |
| Estimare de capacitate și blocaj | [docs/capacity.md](../capacity.md) |

## Rezultat pe scurt

Măsurat pe MacBook-ul echipei (Apple M5, 24 GB RAM), mediana a 3 rulări:

- Obiectivul temei (p95 listare sub 800 ms) e atins la toate nivelurile: 44 ms la 100 de conexiuni și 169 ms chiar și la 400 de conexiuni fără pauză.
- Optimizarea crește throughput-ul cu 62–83% la toate nivelurile (la 100 de conexiuni: 1106 → 1926 req/s) și scade p95 cu 26–50%.
- Blocajul rămas este CPU-ul firului JavaScript (Sequelize și 5 interogări pe cerere), nu baza de date.
- Un experiment suplimentar pe un VM cloud cu 2 vCPU a dat aceeași concluzie, cu cifre mai mici și variație mai mare între rulări.

## Reproducere

```bash
npm run load
```

Durează aproximativ 3 minute. Rezultatele ajung în `load/results/`. Rulați de cel puțin 3 ori pe același calculator (de exemplu cu `-- --out=load/results/mac-1`, `mac-2`, `mac-3`) și raportați mediana.

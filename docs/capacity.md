# Capacitate și test de încărcare

## Mediul de test

| Element | Valoare |
|---|---|
| Mașină | VM cloud Linux, Intel Xeon 2.30 GHz, 2 vCPU partajate, 8 GB RAM |
| Software | Node.js 22.23.5, SQLite prin sqlite3 6.0.1, un singur proces Node |
| Generator de sarcină | autocannon 8.0.0, rulat pe aceeași mașină cu serverul |
| Date | seed determinist: 10.001 studenți, 300 de cursuri, 14.153 de înscrieri |
| Utilizatori | 100 de studenți autentificați, tokenuri alese aleator per cerere |
| Durată | 15 secunde pe nivel |

Generatorul și serverul împart aceleași 2 vCPU, deci cifrele sunt o limită inferioară. Nu le comparați cu rezultate de pe alte calculatoare.

## Workload

| Operație | Pondere | Endpoint |
|---|---:|---|
| Listare catalog (filtre, sortare și pagină aleatoare) | 60% | `GET /api/courses?...` |
| Detaliu curs | 20% | `GET /api/courses/:id` |
| Înscrierile mele | 15% | `GET /api/me/enrollments` |
| Înscriere | 5% | `POST /api/courses/:id/enrollments` |

Fiecare conexiune trimite cererea următoare imediat ce o primește pe cea anterioară, fără pauză de gândire. 100 de conexiuni înseamnă deci mult mai multă sarcină decât 100 de oameni reali.

## Rezultate (varianta optimizată, rularea 1)

| Fază | Conexiuni | Throughput (req/s) | p50 (ms) | p95 (ms) | p95 listare (ms) | Erori | CPU (%) | RSS max (MB) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| nivel 1 | 10 | 535 | 18 | 29 | 27 | 0% | 104 | 284 |
| nivel 2 | 50 | 579 | 84 | 128 | 114 | 0% | 107 | 307 |
| nivel 3 | 100 | 535 | 179 | 278 | 232 | 0% | 108 | 316 |
| saturare | 200 | 491 | 382 | 655 | 529 | 0% | 108 | 331 |
| saturare | 400 | 448 | 820 | 1439 | 949 | 0% | 109 | 362 |

Tabelele complete, ambele variante și ambele rulări, sunt în `load/results/summary.md` și `load/results/summary-run2.md`. Graficele p50, p95, throughput și erori sunt în `load/results/chart.svg` și `load/results/chart-run2.svg`. CPU peste 100% înseamnă că procesul folosește puțin și al doilea nucleu (thread-urile libuv pentru SQLite).

![Grafic rezultate](../load/results/chart.svg)

## Saturare și blocaj

- Throughput-ul atinge maximul pe la 50 de conexiuni (~580 req/s), apoi scade ușor. Peste acest punct, cererile doar stau la coadă, iar latența crește aproape liniar cu numărul de conexiuni.
- CPU-ul procesului Node e la ~100% de la primul nivel. Blocajul este firul JavaScript: Sequelize construiește obiecte pentru fiecare rând, iar o cerere de listare face 5 interogări (token, utilizator, listă, numărare, statutul meu).
- Nu au apărut erori (0 răspunsuri 5xx sau timeout) la niciun nivel. Scrierile serializate (5% din trafic) nu au produs blocaje.

## Estimarea capacității

Obiectivul temei este p95 sub 800 ms pentru listare.

- În testul fără pauze, obiectivul e respectat până la ~200 de conexiuni simultane (p95 listare 529 ms și 515 ms în cele două rulări). La 400 de conexiuni e depășit (949 ms și 1080 ms).
- Capacitate susținută estimată: **~450–500 req/s** cu p95 listare sub 800 ms, pe acest mediu.
- Un student real face o cerere la câteva secunde. Dacă cei 100 de utilizatori activi din profil fac fiecare o cerere la 2 secunde, sarcina e ~50 req/s, de aproximativ 10 ori sub capacitatea estimată.

## Ce s-a optimizat

Indexurile pe coloanele filtrate și sortate plus jurnalul WAL au crescut throughput-ul în toate cele 10 comparații înainte/după. Detalii, cifre și limite în [ADR 002](adr/002-scl-indexuri-si-wal.md).

## Cum reproduceți

```bash
npm install
npm run load                                    # ~3 minute: seed, apoi ambele variante, 5 niveluri fiecare
npm run load -- --duration=30 --variants=optimized
```

Scriptul pregătește bazele în `data/load/`, pornește serverul ca proces separat, autentifică 100 de studenți, rulează nivelurile și scrie `results.json`, `summary.md` și `chart.svg`.

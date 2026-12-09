# Capacitate și test de încărcare

## Mediul de test principal

| Element | Valoare |
|---|---|
| Mașină | MacBook Pro, Apple M5 (10 nuclee), 24 GB RAM, macOS (Darwin 25.6.0), la încărcător |
| Software | Node.js 24.21.0, SQLite prin sqlite3 6.0.1, un singur proces Node |
| Generator de sarcină | autocannon 8.0.0, rulat pe același laptop cu serverul |
| Date | seed determinist: 10.001 studenți, 300 de cursuri, 14.153 de înscrieri |
| Utilizatori | 100 de studenți autentificați, tokenuri alese aleator per cerere |
| Durată | 15 secunde pe nivel, 3 rulări complete (9 decembrie 2026), raportăm mediana |

Generatorul și serverul împart același laptop, deci cifrele sunt o limită inferioară. Nu le comparați cu rezultate de pe alte calculatoare.

## Workload

| Operație | Pondere | Endpoint |
|---|---:|---|
| Listare catalog (filtre, sortare și pagină aleatoare) | 60% | `GET /api/courses?...` |
| Detaliu curs | 20% | `GET /api/courses/:id` |
| Înscrierile mele | 15% | `GET /api/me/enrollments` |
| Înscriere | 5% | `POST /api/courses/:id/enrollments` |

Fiecare conexiune trimite cererea următoare imediat ce o primește pe cea anterioară, fără pauză de gândire. 100 de conexiuni înseamnă deci mult mai multă sarcină decât 100 de oameni reali.

## Rezultate pe MacBook (mediana a 3 rulări)

| Variantă | Fază | Conexiuni | Throughput (req/s) | p50 (ms) | p95 (ms) | p99 (ms) | p95 listare (ms) | Erori | CPU (%) | RSS max (MB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| înainte | nivel 1 | 10 | 1519 | 6 | 10 | 13 | 9 | 0% | 112 | 228 |
| înainte | nivel 2 | 50 | 1296 | 37 | 62 | 85 | 42 | 0% | 107 | 233 |
| înainte | nivel 3 | 100 | 1106 | 81 | 178 | 231 | 87 | 0% | 107 | 247 |
| înainte | saturare | 200 | 965 | 174 | 465 | 595 | 185 | 0% | 111 | 273 |
| înainte | saturare | 400 | 864 | 368 | 1140 | 1412 | 385 | 0% | 110 | 339 |
| după | nivel 1 | 10 | 2459 | 4 | 5 | 7 | 5 | 0% | 124 | 227 |
| după | nivel 2 | 50 | 2203 | 20 | 45 | 60 | 22 | 0% | 117 | 234 |
| după | nivel 3 | 100 | 1926 | 41 | 132 | 166 | 44 | 0% | 120 | 267 |
| după | saturare | 200 | 1724 | 82 | 345 | 413 | 86 | 0% | 121 | 314 |
| după | saturare | 400 | 1584 | 162 | 815 | 989 | 169 | 0% | 122 | 416 |

„Înainte” înseamnă fără indexuri și cu jurnalul implicit; „după” înseamnă indexuri + WAL ([ADR 002](adr/002-scl-indexuri-si-wal.md)). Rulările individuale sunt în `load/results/mac-1`, `mac-2` și `mac-3` (`summary.md`, `results.json`, `chart.svg`). La 100 de conexiuni, throughput-ul optimizat a fost 1897, 1926 și 1931 req/s în cele 3 rulări, deci variația între rulări e sub 2%. CPU peste 100% înseamnă că procesul folosește puțin și al doilea nucleu (thread-urile libuv pentru SQLite).

![Grafic rezultate MacBook](../load/results/mac-2/chart.svg)

## Saturare și blocaj

- Throughput-ul e maxim la 10 conexiuni (~2460 req/s în varianta optimizată) și scade încet pe măsură ce crește numărul de conexiuni. Serverul e deja la capacitate de la primul nivel, iar conexiunile în plus doar așteaptă la coadă: latența crește aproape proporțional cu numărul de conexiuni.
- CPU-ul procesului Node stă la ~107–124% la toate nivelurile. Blocajul este firul JavaScript: Sequelize construiește obiecte pentru fiecare rând, iar o cerere de listare face 5 interogări (token, utilizator, listă, numărare, statutul meu).
- Nu au apărut erori (0 răspunsuri 5xx sau timeout) la niciun nivel, în niciuna dintre rulări. Scrierile serializate (5% din trafic) nu au produs blocaje.

## Estimarea capacității

Obiectivul temei este p95 sub 800 ms pentru listare.

- Pe MacBook, obiectivul e respectat la toate nivelurile testate, inclusiv la 400 de conexiuni fără pauză (p95 listare 169 ms). p95 pe toate operațiile trece de 800 ms abia la 400 de conexiuni (815 ms).
- Capacitate susținută estimată: **~1600–1900 req/s** pe acest laptop, cu p95 la listare sub 200 ms.
- Un student real face o cerere la câteva secunde. Dacă cei 100 de utilizatori activi din profil fac fiecare o cerere la 2 secunde, sarcina e ~50 req/s, de peste 30 de ori sub capacitatea estimată.

## Ce s-a optimizat

Indexurile pe coloanele filtrate și sortate plus jurnalul WAL au crescut throughput-ul pe MacBook cu 62–83%, la toate nivelurile, și au scăzut p95 cu 26–50%. Detalii și limite în [ADR 002](adr/002-scl-indexuri-si-wal.md).

## Experiment suplimentar: VM cloud cu 2 vCPU

Înainte de rulările pe laptop, am rulat același test de 2 ori pe o mașină virtuală cloud (Intel Xeon 2.30 GHz, 2 vCPU partajate, 8 GB RAM, Node.js 22.23.5). Rezultatele sunt în `load/results/summary.md` și `load/results/summary-run2.md`, cu graficele `chart.svg` și `chart-run2.svg`.

- Throughput-ul a fost de ~3–4 ori mai mic decât pe MacBook (de exemplu, ~535 req/s la 100 de conexiuni, varianta optimizată).
- Între cele două rulări, aceeași variantă a variat cu până la ~30% la același nivel, pentru că VM-ul e partajat cu alți utilizatori. Pe MacBook, variația a fost sub 2%.
- Concluzia despre optimizare a fost aceeași: varianta optimizată a câștigat în toate cele 10 comparații.

## Cum reproduceți

```bash
npm install
npm run load -- --out=load/results/mac-1       # ~3 minute; repetați cu mac-2, mac-3
npm run load -- --duration=30 --variants=optimized
```

Scriptul pregătește bazele în `data/load/`, pornește serverul ca proces separat, autentifică 100 de studenți, rulează nivelurile și scrie `results.json`, `summary.md` și `chart.svg`.

# ADR 002: Indexuri și jurnal WAL ca optimizare măsurată

- **Stare:** acceptat
- **Pachet:** SCL
- **Responsabil:** Andronescu Mihai Alexandru

## Problema

Profilul temei are 100 de utilizatori activi care navighează în principal catalogul, iar obiectivul este p95 sub 800 ms la listare. Trebuie să aflăm unde apare blocajul și să aplicăm o optimizare a cărei valoare o putem măsura înainte și după.

## Alternative evaluate

| Variantă | Pentru | Contra | Decizie |
|---|---|---|---|
| A. Indexuri pe coloanele filtrate și sortate + `journal_mode=WAL` | Schimbare mică, fără cod nou de aplicație, efect direct asupra interogărilor de listare și a celor pe `studentId` | Indexurile încetinesc puțin scrierile și ocupă spațiu | **Aleasă** |
| B. Cache în memorie pentru catalog | Elimină interogări la citire | Datele de locuri libere se schimbă la fiecare înscriere; invalidarea e greu de făcut corect și ar putea afișa locuri care nu mai există | Respinsă pentru acum |
| C. Mai multe procese Node (cluster) | Folosește mai multe nuclee | Strică ipoteza din ADR 001 (coada de scrieri e per proces) | Respinsă, vezi ADR 001 |
| D. SQL scris de mână în loc de Sequelize | Mai puțin CPU per cerere | Cod mai greu de întreținut, pierdem validările modelului | Amânată; e următorul blocaj măsurat |

## Decizia

`DB_OPTIMIZED=true` (implicit) creează la pornire:

- `courses_department_title (department, title)` și `courses_title (title)` pentru filtrare și sortare în catalog;
- `enrollments_course_status (courseId, status, id)` pentru lista de așteptare, numărători și promovare;
- `enrollments_student_status (studentId, status)` pentru „Înscrierile mele” și pentru statutul afișat în catalog;
- `tokens_user (userId)`;
- `PRAGMA journal_mode = WAL` și `synchronous = NORMAL`, ca cititorii să nu aștepte după scriitor.

Varianta „înainte” folosește aceleași date, fără aceste indexuri și cu jurnalul implicit (`DELETE`). Scriptul `load/load-test.js` pregătește ambele baze din același seed.

## Experiment

Același workload pentru ambele variante: 60% listări cu filtre aleatoare, 20% detaliu de curs, 15% „Înscrierile mele”, 5% înscrieri. Am rulat 3 niveluri (10, 50, 100 de conexiuni) și 2 niveluri de saturare (200, 400), câte 15 secunde fiecare, cu 100 de utilizatori autentificați. Rezultatele complete sunt în `docs/capacity.md` și `load/results/`.

Am rulat testul complet de două ori, în același mediu.

| Conexiuni | Throughput înainte → după (rularea 1) | (rularea 2) | p95 înainte → după (rularea 1) | (rularea 2) |
|---:|---:|---:|---:|---:|
| 10 | 385 → 535 req/s | 432 → 479 req/s | 39 → 29 ms | 36 → 34 ms |
| 50 | 415 → 579 req/s | 372 → 478 req/s | 173 → 128 ms | 193 → 151 ms |
| 100 | 444 → 535 req/s | 316 → 513 req/s | 311 → 278 ms | 429 → 297 ms |
| 200 | 410 → 491 req/s | 291 → 457 req/s | 700 → 655 ms | 967 → 641 ms |
| 400 | 392 → 448 req/s | 284 → 403 req/s | 1420 → 1439 ms | 1995 → 1491 ms |

Varianta optimizată are throughput mai mare în toate cele 10 comparații. La nivelurile de lucru (50 și 100 de conexiuni) câștigul de throughput e între +20% și +62%, iar p95 scade cu 11–31%. La 400 de conexiuni în rularea 1, p95 e practic egal: acolo serverul e saturat de CPU în ambele variante.

## Limite

- Câștigul scade spre saturare. În ambele variante, procesul Node stă la ~100% CPU (un singur fir), deci blocajul se mută din baza de date în JavaScript: Sequelize construiește modele, iar fiecare cerere face 4–5 interogări (token, utilizator, listă, numărare, statutul meu). Următorii pași măsurabili ar fi varianta D și unirea verificării tokenului cu încărcarea utilizatorului într-o singură interogare.
- Măsurătorile sunt din mediul descris în `docs/capacity.md` (mașină virtuală cloud cu 2 vCPU, partajată). Între cele două rulări, aceeași variantă a variat cu până la ~30% la același nivel, deci comparăm doar variante rulate în aceeași sesiune. Nu se compară cu valori obținute pe alte calculatoare. Pe laptopul echipei recomandăm cel puțin 3 rulări și raportarea medianei.

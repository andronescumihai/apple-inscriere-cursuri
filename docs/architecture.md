# Arhitectură

## Privire de ansamblu

```
Browser (React SPA)
   │  fetch /api/... cu antet Authorization: Bearer <token>
   ▼
Express 5 (un singur proces Node)
   ├─ http/        rute, validarea intrărilor, autentificare, roluri, erori centralizate
   ├─ domain/      reguli de business: cursuri, înscrieri, stări, notificări
   └─ db.js        modele Sequelize, triggere și indexuri SQLite, coada de scrieri
   │                                   │
   ▼                                   ▼ (după commit, asincron)
SQLite (fișier data/app.sqlite)    Serviciul de notificări (simulator HTTP local)
```

În producție, același proces Express servește și interfața compilată din `client/dist`. Fallback-ul SPA trimite `index.html` doar pentru navigări `GET`/`HEAD` care acceptă HTML, sunt în afara `/api` și nu au extensie de fișier. Un fișier static lipsă sau o rută API necunoscută primesc tot `404`.

## Responsabilități pe straturi

| Strat | Fișiere | Ce face |
|---|---|---|
| HTTP | `server/src/http/app.js`, `validation.js`, `auth-middleware.js` | Potrivește metoda și calea, validează corpul și query-ul, verifică tokenul și rolul, traduce rezultatul în stare HTTP și JSON |
| Domeniu | `server/src/domain/*.js` | Regulile temei: rezervarea locului, lista de așteptare, promovarea, perioada de înscriere, rapoartele, livrarea notificărilor |
| Persistență | `server/src/db.js` | Modele, constrângeri, triggere de integritate, indexuri de performanță, serializarea scrierilor |

Rutele nu conțin reguli de business, iar serviciile nu cunosc HTTP-ul. Serviciile aruncă `ApiError(status, code, message)`, iar middleware-ul central de erori îl transformă în `{ error: { code, message } }`.

## Model de date

| Tabel | Câmpuri principale | Constrângeri |
|---|---|---|
| `Users` | `id`, `email`, `fullName`, `role`, `passwordSalt`, `passwordHash` | `email` unic, `role ∈ {student, admin}` |
| `Tokens` | `id`, `tokenHash`, `userId`, `expiresAt`, `revokedAt` | `tokenHash` unic, FK către `Users` cu ștergere în cascadă |
| `Courses` | `id`, `code`, `title`, `department`, `description`, `credits`, `capacity`, `activeCount`, `enrollmentOpensAt`, `enrollmentClosesAt` | `code` unic; trigger: `0 ≤ activeCount ≤ capacity`; trigger: închiderea e după deschidere |
| `Enrollments` | `id`, `studentId`, `courseId`, `status`, `createdAt`, `statusChangedAt` | `status ∈ {active, waitlisted, cancelled}`; index unic parțial pe `(studentId, courseId)` pentru stările deschise; trigger: numărul rândurilor active nu depășește capacitatea |
| `Notifications` | `id`, `type`, `idempotencyKey`, `status`, `attempts`, `lastError`, `enrollmentId`, `userId` | `idempotencyKey` unic |

`Courses.activeCount` este un contor denormalizat, ca listarea să nu numere înscrierile la fiecare cerere. Contorul se modifică doar prin `UPDATE ... WHERE activeCount < capacity` și e verificat de trigger. Testele confirmă că rămâne egal cu numărul rândurilor active.

## API

Toate rutele sunt sub `/api`. Corpurile sunt JSON. Răspunsurile de succes au forma `{ data }`, iar erorile `{ error: { code, message, details? } }`.

| Metodă și cale | Rol | Succes | Erori relevante |
|---|---|---|---|
| `POST /auth/register` | public | `201` + token, rol student | `400 validation_failed`, `409 email_taken` |
| `POST /auth/login` | public | `201` + token | `400`, `401 invalid_credentials` (același mesaj pentru cont inexistent) |
| `POST /auth/logout` | autentificat | `204` | `401` |
| `GET /me` | autentificat | `200` utilizatorul curent | `401` |
| `GET /departments` | autentificat | `200` lista departamentelor | `401` |
| `GET /courses?q&department&openOnly&sort&order&page&pageSize` | autentificat | `200 { data, page }` | `400 invalid_query` |
| `GET /courses/:id` | autentificat | `200` curs + `waitlistCount` + `myEnrollment` | `404 course_not_found` |
| `POST /courses` | admin | `201` + `Location` | `400`, `403`, `409 course_code_taken` |
| `PATCH /courses/:id` | admin | `200` + `meta.promotedEnrollmentIds` | `400`, `403`, `404`, `409 capacity_below_active` |
| `GET /courses/:id/enrollments` | admin | `200` lista studenților (activi, apoi în așteptare) | `403`, `404` |
| `POST /courses/:id/enrollments` | student | `201` înscriere `active` sau `waitlisted` + `Location` | `403`, `404`, `409 already_enrolled`, `409 enrollment_window_closed` |
| `GET /me/enrollments` | student | `200` înscrierile proprii cu poziția în așteptare | `403` |
| `PATCH /enrollments/:id` `{ "status": "cancelled" }` | proprietar sau admin | `200` + `meta.promotedEnrollmentIds` | `400`, `404`, `409 invalid_transition`, `409 enrollment_window_closed` |
| `GET /reports/courses` | admin | `200` totaluri, notificări, ocupare pe curs | `403` |
| `POST /notifications/retry` | admin | `200 { sent, failed }` | `403` |

Anularea este un `PATCH` pe starea înscrierii, nu un `DELETE`, pentru că rândul rămâne în istoric cu starea `cancelled`.

## Securitate

- **Parole:** scrypt cu sare aleatoare pentru fiecare cont. Studenții sintetici din seed folosesc aceeași sare și același hash, ca seed-ul să dureze sub o secundă; asta e acceptabil doar pentru datele de test.
- **Tokenuri:** 32 de octeți aleatori, trimiși clientului o singură dată. În baza de date stă doar hash-ul SHA-256. Expiră după `TOKEN_TTL_HOURS` și pot fi revocate (logout). Fiecare cerere reîncarcă utilizatorul și rolul din baza de date.
- **Stocare în browser:** tokenul stă în `sessionStorage`, ca să supraviețuiască unui refresh, dar nu și închiderii filei. Nu folosim cookie-uri, deci nu există risc CSRF. Riscul rămas este XSS: React escapează textul, iar aplicația nu folosește `dangerouslySetInnerHTML`.
- **CORS:** nu este activat. În dezvoltare, Vite face proxy către backend, iar în producție interfața și API-ul au aceeași origine.
- **Autorizare pe obiect:** un student vede și anulează doar înscrierile proprii; pentru înscrierile altora primește `404`.
- **Interogări:** toate trec prin Sequelize sau prin `sequelize.query` cu `replacements`. Valorile nu sunt concatenate în SQL.
- **Erori:** mesajele interne nu ajung la client (`500 internal_error`). Serverul scrie în jurnal doar mesajul erorii, fără date de cerere sau tokenuri.
- **Antete:** `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` pe API, fără `X-Powered-By`. Corpul cererii e limitat la 16 KB.

## Integrarea externă (notificări)

1. Promovarea unui student creează, în aceeași tranzacție, un rând `Notifications` cu cheia `promotion-<enrollmentId>` și starea `pending`.
2. După commit, `notifier.dispatchSoon()` pornește livrarea în fundal. Răspunsul HTTP către student nu așteaptă serviciul extern.
3. Fiecare livrare are timeout (`NOTIFIER_TIMEOUT_MS`) și cel mult `NOTIFIER_MAX_ATTEMPTS` încercări, cu pauză de 200 ms × numărul încercării. Se reîncearcă doar la timeout, eroare de rețea, 408, 429 și 5xx.
4. Rezultatul ajunge în baza de date (`sent` sau `failed`, `attempts`, `lastError`). Administratorul vede numărătoarea în raport și poate retrimite notificările eșuate.
5. Cheia de idempotență face retrimiterea sigură: simulatorul răspunde `200 duplicate` și nu livrează de două ori.

## Concurență

Toate scrierile trec prin `db.serializeWrite`, o coadă în proces care rulează pe rând tranzacțiile de scriere. Motivul, alternativele și limitele sunt în [ADR 001](adr/001-con-serializarea-scrierilor.md).

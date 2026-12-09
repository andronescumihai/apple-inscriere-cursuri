# Testare

## Comenzi

| Comandă | Ce rulează |
|---|---|
| `npm test` | 36 de teste backend cu `node:test`; fiecare test pornește serverul pe un port aleator, cu bază SQLite proprie într-un director temporar |
| `npm run coverage` | aceleași teste, plus raport c8 în terminal și în `coverage/index.html` |
| `npm run e2e` | compilează interfața și rulează un flux complet în Chromium (Playwright) |
| `npm run con:demo` | 20 de cereri simultane pentru ultimul loc, cu tabel și verificare în DB |
| `npm run load` | testul de încărcare, vezi `docs/capacity.md` |

## Ce acoperă testele

| Fișier | Tip | Ce verifică |
|---|---|---|
| `domain.test.js` | unitate | tranzițiile permise ale înscrierii, capetele ferestrei de înscriere, validarea query-ului, a cursului și a înregistrării, configurația, generatorul determinist |
| `auth.test.js` | integrare + negative | înregistrare, email duplicat, același răspuns pentru parolă greșită și cont inexistent, antete invalide, expirare, logout, parola și tokenul nu sunt salvate în clar |
| `courses.test.js` | integrare + negative | filtrare, căutare, sortare, paginare; studentul primește `403` pe toate operațiile de administrare; creare și modificare cu validare; raport |
| `enrollments.test.js` | integrare + invariante | locul activ și lista de așteptare, duplicat `409`, fereastra închisă `409`, promovare FIFO cu notificare livrată, anularea înscrierii altcuiva dă `404`, tranziție invalidă `409`, mărirea și micșorarea capacității, triggerele și indexul unic resping scrieri directe în DB |
| `concurrency.test.js` | CON | 20 de studenți pentru 1 loc; același student de 20 de ori; anulări și înscrieri amestecate; verificarea finală în DB |
| `notifier.test.js` | integrare externă | reîncercare după 503 și timeout, limită de încercări, eroare permanentă fără reîncercare, idempotență cu simulatorul real, timeout pe simulator lent, pană totală |
| `http.test.js` | negative | JSON incorect, corp prea mare, rută API necunoscută, `500` fără detalii interne și recuperare, fallback SPA restrâns |
| `e2e/enrollment-flow.test.js` | end-to-end | Ana ocupă singurul loc, Ion intră pe listă (locul 1), Ana anulează din „Înscrierile mele”, Ion devine „Înscris”; verificare în DB; un student redirecționat de pe `/admin/cursuri` |

Testele verifică rezultate observabile (stare HTTP, corp, rânduri în DB), nu apeluri interne.

## Coverage (backend)

Rulat cu `npm run coverage` pe codul din `server/src`.

| Fișier | Statements | Branches |
|---|---:|---:|
| **Total** | **99.0%** | **94.98%** |
| config.js | 100% | 100% |
| db.js | 97.58% | 80% |
| domain/auth-service.js | 96.42% | 92.3% |
| domain/course-service.js | 98.82% | 91.93% |
| domain/enrollment-service.js | 100% | 94.44% |
| domain/enrollment-states.js | 100% | 100% |
| domain/notifier.js | 100% | 97.67% |
| domain/passwords.js | 100% | 100% |
| http/app.js | 98.02% | 92.15% |
| http/auth-middleware.js | 100% | 100% |
| http/validation.js | 100% | 97.93% |

Pragurile propuse sunt ≥70% statements și ≥60% branches.

**Excluderi:**

- `server/src/seed.js` e un script de generare a datelor; e rulat indirect de testul de încărcare.
- `server/src/server.js` conține doar pornirea procesului; funcția `listen` din el e folosită de toate testele.
- Codul din `client/` nu intră în coverage-ul backend; interfața e verificată de testul E2E.
- `node_modules`, `load/` și `tools/` nu sunt cod de aplicație backend.

## Lacune și riscuri

| Ce nu e testat automat | Risc |
|---|---|
| Ramurile de eroare neașteptată la înregistrare și la crearea unui curs (rearuncarea erorilor care nu sunt de unicitate) | Mic: ajung la handlerul central, care e testat separat |
| Închiderea bazei când inițializarea eșuează (`db.js`, liniile 119–121) | Mic: apare doar dacă fișierul DB e corupt sau nu poate fi creat |
| Componentele React luate separat | Mediu: o regresie vizuală pe o pagină neacoperită de E2E (de exemplu formularul de administrare) nu e prinsă automat |
| Mai multe procese Node pe același fișier SQLite | Mare dacă cineva rulează în cluster: coada de scrieri nu mai coordonează procesele (vezi ADR 001) |
| Fusuri orare diferite între browser și server la editarea perioadelor | Mic: interfața convertește ora locală în ISO UTC, dar nu există test pentru alt fus orar |

## Dependențe

`npm audit --omit=dev` raportează 0 vulnerabilități. Pentru `tar` (folosit la instalarea `sqlite3`) și `uuid` (folosit de Sequelize) am adăugat `overrides` în `package.json`. Rămân 4 avertismente de severitate moderată în `glob` și `minimatch`, care sunt dependențe ale lui `c8`, folosit doar local pentru coverage.

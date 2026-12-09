# Înscriere la cursuri opționale

Proiect Tehnologii Web 2026-2027, echipa **Apple**: Andronescu Mihai Alexandru și Brumaru Răzvan.

Tema 1: studenții aleg cursuri opționale cu locuri limitate, iar administratorii gestionează cursurile, capacitățile, perioadele de înscriere și rapoartele. Când un curs e plin, studentul intră pe lista de așteptare și primește locul automat dacă cineva renunță.

Pachete arhitecturale obligatorii: **CON** (concurență și consistență) și **SCL** (scalabilitate și capacitate).

## Tehnologii

- Node.js 22 LTS, Express 5, module ECMAScript, fără TypeScript.
- Sequelize 6 cu SQLite (fișier local, fără server de bază de date).
- React 19, Vite 7 și React Router 7 pentru interfață.
- Teste cu `node:test`, coverage cu c8, E2E cu Playwright, încărcare cu autocannon.

## Instalare și pornire

Ai nevoie de Node.js 22 sau mai nou.

```bash
npm install
cp .env.example .env      # opțional; valorile implicite merg și fără
npm run seed              # creează data/app.sqlite cu 10.000 de studenți și 300 de cursuri
npm run build             # compilează interfața în client/dist
npm start                 # pornește aplicația pe http://127.0.0.1:3000
```

Conturi demo (doar pentru rulare locală):

| Rol | Email | Parolă |
|---|---|---|
| Administrator | `admin@apple.test` | `Admin123!` |
| Student | `student@apple.test` | `Student123!` |
| Studenți sintetici | `student00001@apple.test` … `student10000@apple.test` | `Student123!` |

Variabilele de mediu sunt în `.env.example`. Serverul le citește din mediul procesului. Pe macOS sau Linux le poți da direct, de exemplu `PORT=4000 npm start`.

### Mod dezvoltare

Rulează în două terminale:

```bash
npm run dev          # backend cu repornire automată, port 3000
npm run dev:client   # Vite pe http://localhost:5173, cu proxy către /api
```

### Serviciul extern de notificări

Când un student e promovat de pe lista de așteptare, backend-ul trimite o notificare către un serviciu extern. Pentru demonstrație folosim un simulator local:

```bash
npm run notifier                                  # pornește pe portul 4100
NOTIFIER_FAIL_RATE=0.5 npm run notifier           # jumătate din cereri primesc 503
NOTIFIER_DELAY_MS=3000 npm run notifier           # răspunsuri lente, provoacă timeout
```

Fără simulator, notificările ajung în starea `failed`, iar administratorul le poate retrimite din pagina de administrare.

## Teste

```bash
npm test             # 36 de teste backend: unitare, integrare API+DB, negative, CON
npm run coverage     # același set, cu raport statement/branch în coverage/
npm run e2e          # compilează interfața și rulează fluxul complet în Chromium
npm run con:demo     # 20 de cereri simultane pentru ultimul loc, cu verificare în DB
npm run load         # testul de încărcare SCL (aproximativ 3 minute)
```

Pentru E2E, Playwright are nevoie o singură dată de browser: `npx playwright install chromium`.

Testul de încărcare acceptă parametri: `npm run load -- --duration=30 --levels=10,50,100 --saturation=200,400`. Rezultatele ajung în `load/results/`.

## Structura proiectului

```
server/src/        backend Express (domain/ = reguli de business, http/ = rute și validare)
server/tests/      teste backend
client/            interfața React (Vite)
e2e/               test end-to-end în browser
load/              script CON demonstrativ, test de încărcare și rezultate
tools/             simulatorul serviciului extern de notificări
docs/              cerințe, arhitectură, ADR, testare, capacitate, utilizarea AI, pachete
```

## Documentație

- [Cerințe și criterii de acceptare](docs/requirements.md)
- [Arhitectură, model de date și API](docs/architecture.md)
- [Decizii arhitecturale (ADR)](docs/adr/)
- [Testare și coverage](docs/testing.md)
- [Capacitate și test de încărcare](docs/capacity.md)
- [Utilizarea AI](docs/ai-usage.md)
- [Pachetul CON](docs/packages/CON.md) și [pachetul SCL](docs/packages/SCL.md)

## Contribuții

| Membru | Arie principală |
|---|---|
| Andronescu Mihai Alexandru | Interfața React, testul E2E, pachetul SCL (test de încărcare, optimizare, raport de capacitate) |
| Brumaru Răzvan | Backend Express și Sequelize, autentificare, reguli de business, pachetul CON (strategia de concurență și testele ei) |

Istoricul `git log` arată autorul fiecărei etape. Fișierul `.mailmap` leagă adresa provizorie a lui Răzvan de adresa lui reală (vezi secțiunea de mai jos).

### Adresa de email a lui Răzvan în git

Commit-urile lui Răzvan folosesc deocamdată adresa provizorie `razvan.brumaru@echipa-apple.local`. Înlocuiți `adresa-reala-razvan@exemplu.ro` din `.mailmap` cu adresa lui reală. `git log` și `git shortlog` vor afișa adresa corectă fără rescrierea istoricului.

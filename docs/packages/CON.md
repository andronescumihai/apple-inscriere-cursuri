# Pachetul CON: concurență și consistență

**Responsabil:** Brumaru Răzvan

## Cerința

Operații concurente asupra aceleiași resurse limitate (locurile unui curs), cu integritatea protejată de server și de baza de date. Verificare obligatorie: cel puțin 20 de cereri concurente pentru capacitate insuficientă, verificarea răspunsurilor și a stării persistente, fără supraalocare.

## Implementare

- Rezervarea locului: `UPDATE ... WHERE activeCount < capacity` în `server/src/domain/enrollment-service.js`.
- Serializarea scrierilor: `db.serializeWrite` în `server/src/db.js`.
- Invariante în SQLite: triggere pentru contor și pentru numărul rândurilor active, plus index unic parțial pentru o singură înscriere deschisă per student și curs (`server/src/db.js`).
- Promovarea de pe lista de așteptare, în aceeași tranzacție cu anularea.

Decizia completă, cu prototipul respins (79 s față de 29 ms), e în [ADR 001](../adr/001-con-serializarea-scrierilor.md).

## Dovezi reproductibile

```bash
npm run con:demo      # 20 de cereri simultane, tabel cu rezultate și verificare în DB
npm test              # include server/tests/concurrency.test.js
```

Ieșirea demo-ului, rulat pe mediul din `docs/capacity.md`:

```
Durată totală: 94 ms
Verificare în baza de date: capacitate=1, contor=1, rânduri active=1, pe listă=19
REZULTAT: OK, nicio supraalocare.
```

Parametri: `CON_REQUESTS=50 CON_CAPACITY=5 npm run con:demo`.

## Scenarii testate

| Scenariu | Rezultat așteptat și verificat |
|---|---|
| 20 de studenți diferiți, 1 loc | 20 × `201`, 1 `active`, 19 `waitlisted` cu pozițiile 1–19; în DB contorul = 1 și un singur rând activ |
| Același student, 20 de cereri simultane | 1 × `201`, 19 × `409 already_enrolled`; un singur rând în DB |
| 3 anulări și 10 înscrieri simultane la un curs cu 3 locuri | contorul = rândurile active = 3; lista de așteptare are 10 rânduri |
| Scriere directă în DB care ar depăși capacitatea | respinsă de trigger (`capacity_invariant_violated`) |
| A doua înscriere deschisă scrisă direct în DB | respinsă de indexul unic |

## Limite

Coada de scrieri funcționează într-un singur proces Node. Pentru mai multe procese, invariantele rămân apărate de SQLite, dar e nevoie de un server de bază de date pentru răspunsuri curate sub concurență. Detalii în ADR 001.

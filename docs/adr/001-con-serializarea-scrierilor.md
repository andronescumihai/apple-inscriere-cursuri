# ADR 001: Coadă de scrieri în proces + invariante în SQLite pentru ultimul loc

- **Stare:** acceptat
- **Pachet:** CON
- **Responsabil:** Brumaru Răzvan

## Problema

Mulți studenți cer în același timp ultimul loc al unui curs. Serverul trebuie să accepte exact atâtea înscrieri active câte locuri sunt, iar pe ceilalți să-i pună pe lista de așteptare. Starea din baza de date trebuie să rămână corectă chiar dacă o parte din cod ar ocoli regula.

## Alternative evaluate

| Variantă | Ce am observat | Decizie |
|---|---|---|
| A. Citim `activeCount`, comparăm în JavaScript, apoi scriem | Între citire și scriere poate intra altă cerere, deci două cereri văd același ultim loc liber și supraalocă. | Respinsă |
| B. Tranzacții Sequelize concurente, `IMMEDIATE`, cu reîncercare la `SQLITE_BUSY` | Am rulat un prototip cu 20 de cereri. Pe SQLite, Sequelize deschide o conexiune nouă pentru fiecare tranzacție, iar conexiunile se blochează reciproc. Cele 20 de cereri au durat **79 de secunde** din cauza reîncercărilor. | Respinsă |
| C. Coadă de scrieri în proces + `UPDATE` condiționat + triggere și index unic | Același scenariu a durat **29 ms** în prototip și **94 ms** prin HTTP (`npm run con:demo`), cu un singur loc ocupat. | **Aleasă** |
| D. Server de bază de date (PostgreSQL) cu `SELECT ... FOR UPDATE` | Ar permite mai multe procese, dar adaugă un serviciu de instalat și administrat. Tema permite SQLite, iar volumul nu cere asta. | Amânată, vezi limitele |

## Decizia

Trei straturi de protecție, fiecare suficient singur pentru invariantul de capacitate:

1. **Coada de scrieri** (`db.serializeWrite` în `server/src/db.js`). Tranzacțiile de scriere rulează una după alta în procesul Node. SQLite acceptă oricum un singur scriitor, așa că nu pierdem paralelism real, dar evităm blocajele `SQLITE_BUSY`. Citirile nu trec prin coadă.
2. **Rezervarea atomică a locului**: `UPDATE Courses SET activeCount = activeCount + 1 WHERE id = ? AND activeCount < capacity`. Numărul de rânduri modificate (0 sau 1) decide dacă înscrierea e `active` sau `waitlisted`. Nu există o citire separată care să poată fi depășită de altă cerere.
3. **Invariante în baza de date**:
   - triggerele `courses_counter_guard_update` (contor între 0 și capacitate) și `enrollments_active_guard_*` (numărul rândurilor active nu depășește capacitatea) opresc orice scriere greșită, inclusiv SQL scris de mână;
   - indexul unic parțial `enrollments_one_open_per_student` interzice două înscrieri deschise ale aceluiași student la același curs.

Promovarea de pe lista de așteptare rulează în aceeași tranzacție cu anularea, deci nu există un moment în care locul e liber și altă cerere îl poate „fura” înaintea primului din listă.

## Experiment și teste

- `server/tests/concurrency.test.js`:
  - 20 de studenți diferiți trimit simultan cereri pentru un curs cu 1 loc: 20 × `201`, exact 1 `active`, 19 `waitlisted` cu pozițiile 1–19, iar în DB `activeCount = 1` și un singur rând activ;
  - același student trimite 20 de cereri simultane: 1 × `201` și 19 × `409`, un singur rând;
  - 3 anulări și 10 înscrieri amestecate: la final, contorul este egal cu rândurile active și cu capacitatea.
- `server/tests/enrollments.test.js`: scrieri directe în DB care ocolesc serviciul sunt respinse de triggere și de index.
- `npm run con:demo`: demonstrație cu tabel, durate per cerere și verificarea finală în DB.

## Limite

- Coada există doar în procesul curent. Dacă se pornesc mai multe procese Node pe același fișier SQLite, coada nu le mai coordonează. Triggerele și indexul unic păstrează totuși invariantele, dar cererile concurente ar primi erori `SQLITE_BUSY` în loc de răspunsuri curate. Pentru mai multe procese, varianta D devine necesară.
- O tranzacție lentă întârzie toate scrierile din spatele ei. Tranzacțiile sunt scurte (câteva interogări), deci la volumul temei nu e o problemă, dar nu trebuie puse apeluri de rețea în interiorul lor. De aceea notificarea externă se trimite după commit.
- Sequelize raportează abaterea unui trigger SQLite ca `UniqueConstraintError`. Serviciul verifică mesajul original ca să nu confunde o încălcare a capacității cu o înscriere duplicată.

# Utilizarea AI

## Instrumente

| Instrument | Pentru ce l-am folosit |
|---|---|
| Claude (Anthropic), ca agent de codare cu acces la folderul proiectului și la un mediu de execuție | Analiza cerințelor din fișele temei, propunerea arhitecturii, scrierea codului backend și frontend, a testelor, a scripturilor de încărcare și a documentației, rularea testelor și a măsurătorilor |

Agentul a lucrat după fișele temei (`00-general-specifications.md`, `01-architectural-challenges.md`, `tema1-course-enrollment.md`) și după playbook-ul echipei din folderul `Skills`: design înainte de cod, teste pe comportament, verificare pe artefactul real.

Codul generat a fost rulat și verificat de fiecare dată: teste automate, build, capturi de ecran ale interfeței, rulări repetate ale testului de încărcare. Responsabilitatea pentru cod rămâne a echipei. Fiecare membru trebuie să poată explica fluxurile din aria lui.

## Cazuri tehnice semnificative

Cazurile de mai jos au apărut în timpul dezvoltării. Secțiunea „Inspecția mea” o completează fiecare student după ce reproduce cazul pe calculatorul propriu.

### Cazul lui Brumaru Răzvan: concurența pe ultimul loc (CON)

- **Cerința:** 20 de cereri simultane pentru un loc, fără supraalocare, cu verificarea stării din DB.
- **Ce a propus agentul inițial:** tranzacții Sequelize concurente de tip `IMMEDIATE`, cu reîncercare la `SQLITE_BUSY`, și `UPDATE ... WHERE activeCount < capacity` pentru rezervare.
- **Verificarea:** un prototip cu 20 de cereri a arătat două defecte:
  1. a durat 79 de secunde, pentru că Sequelize deschide pe SQLite câte o conexiune pentru fiecare tranzacție, iar acestea se blocau reciproc;
  2. contorul cursului a crescut la 1, dar toate cele 20 de înscrieri au fost salvate ca `waitlisted`. Codul citea numărul de rânduri modificate dintr-un câmp greșit al rezultatului (`meta.changes`), deci starea din DB era inconsistentă.
- **Remedierea:** scrieri serializate printr-o coadă în proces și citirea corectă a rândurilor modificate cu `QueryTypes.UPDATE`. Rezultat: 29 ms și o stare corectă. Am adăugat triggere și un index unic parțial ca a doua linie de apărare.
- **Al doilea defect, prins de un test:** când un trigger SQLite oprește o scriere, Sequelize raportează eroarea ca `UniqueConstraintError`. Serviciul ar fi răspuns „ești deja înscris” la o încălcare de capacitate. Testul de invariante a picat, iar serviciul verifică acum mesajul original al erorii.
- **Rezultatul:** `server/tests/concurrency.test.js`, `npm run con:demo`, [ADR 001](adr/001-con-serializarea-scrierilor.md).
- **Inspecția mea:** Am rulat `npm run con:demo` și `node --test server/tests/concurrency.test.js` pe MacBook-ul echipei. În demo, din 20 de cereri simultane pentru un curs cu un singur loc, un singur student (con3) a primit locul, iar ceilalți 19 au intrat pe lista de așteptare cu pozițiile 1–19, totul în 27 ms; verificarea din baza de date a arătat capacitate 1, contor 1 și un singur rând activ, deci nicio supraalocare. Testul de concurență a trecut cu 3 din 3 teste. În `enrollment-service.js` am văzut că locul se rezervă cu un singur `UPDATE ... WHERE activeCount < capacity`, deci baza de date verifică și ocupă locul în același pas, iar două cereri nu pot vedea același loc liber. Prima variantă a durat 79 de secunde pentru că fiecare tranzacție deschidea propria conexiune la SQLite și conexiunile se blocau una pe alta; cu coada de scrieri, tranzacțiile rulează pe rând și totul durează câteva zeci de milisecunde.

### Cazul lui Andronescu Mihai Alexandru: măsurătorile SCL și dependențele frontend

- **Cerința:** trei niveluri de sarcină, saturare și o optimizare măsurată înainte/după.
- **Ce a făcut agentul:** a scris testul de încărcare și a rulat varianta fără indexuri și varianta cu indexuri + WAL. În primul draft al ADR 002 a scris că variația între rulări e „de aproximativ ±10%”, fără să fi repetat măsurătoarea.
- **Verificarea:** la recitirea documentului, afirmația nu avea dovadă. Am rulat tot testul a doua oară. Variația reală pe mediul cloud a fost de până la ~30% la același nivel (de exemplu, varianta fără indexuri la 100 de conexiuni: 444 vs 316 req/s).
- **Remedierea:** ADR 002 și `docs/capacity.md` raportează acum ambele rulări. Concluzia se sprijină pe faptul că varianta optimizată câștigă în toate cele 10 comparații, nu pe o singură cifră. Recomandarea pentru echipă este de cel puțin 3 rulări și raportarea medianei.
- **Al doilea caz:** agentul a fixat `react-router-dom` la 7.9.4. `npm audit` a semnalat vulnerabilități cunoscute în acea versiune. Am trecut la 7.18.7 și am adăugat `overrides` pentru `tar` și `uuid`. Testele, build-ul și E2E-ul au trecut după actualizare.
- **Al treilea caz, la E2E:** testul a raportat că bifa „Doar cu înscrieri deschise” nu își schimbă starea. Verificarea manuală în browser a arătat că interfața funcționează, iar URL-ul se actualizează. Cauza era momentul în care testul citea starea bifei, în timpul tranziției de rută din React Router. Testul face acum clic și așteaptă URL-ul, adică exact ce vede utilizatorul.
- **Rezultatul:** `load/results/`, [ADR 002](adr/002-scl-indexuri-si-wal.md), `e2e/enrollment-flow.test.js`.
- **Inspecția mea:** Am rulat `npm run load` de 3 ori pe MacBook (Apple M5, 24 GB RAM); rezultatele sunt în `load/results/mac-1`, `mac-2` și `mac-3` și au ieșit foarte apropiate între rulări. La 100 de conexiuni, varianta optimizată a avut în mediană 1926 req/s și p95 de 132 ms, față de 1106 req/s și 178 ms fără indexuri, deci optimizarea a adus aproximativ 74% mai mult throughput și o latență p95 cu 25% mai mică. Throughput-ul e cel mai mare la 10 conexiuni (~2460 req/s) și scade după aceea, iar la 400 de conexiuni p95 ajunge la 815 ms. Coloana CPU arată ~120% tot timpul, deci serverul Node e ocupat continuu și cererile în plus doar așteaptă la coadă, de aceea latența crește atât de mult la sarcină mare.

## Ce nu am delegat

- Alegerea temei și a pachetelor (din fișa profesorului).
- Împărțirea responsabilităților în echipă.
- Verificarea finală pe calculatoarele proprii și susținerea proiectului.

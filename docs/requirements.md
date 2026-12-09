# Cerințe

## Actori și roluri

| Rol | Ce poate face | Ce nu poate face |
|---|---|---|
| Student | Caută și filtrează cursuri, se înscrie, intră pe lista de așteptare, își anulează înscrierile proprii, își vede statutul și poziția în așteptare | Nu creează și nu modifică cursuri, nu vede rapoarte, nu vede lista de studenți a unui curs, nu anulează înscrierile altora |
| Administrator | Creează și modifică cursuri, capacități și perioade de înscriere, vede lista de studenți a fiecărui curs, vede rapoartele, anulează orice înscriere, retrimite notificările eșuate | Nu se înscrie la cursuri |
| Sistem | Promovează primul student de pe lista de așteptare când se eliberează un loc și trimite notificarea către serviciul extern | |

Rolul vine din baza de date, nu din cererea clientului. Înregistrarea publică creează doar conturi de student.

## Reguli de business și invariante

1. **Capacitate.** Numărul înscrierilor active ale unui curs nu depășește niciodată capacitatea. Regula e impusă în serviciu (rezervare atomică a locului) și în baza de date (triggere care opresc orice scriere care ar depăși capacitatea).
2. **Unicitate.** Un student are cel mult o înscriere deschisă (activă sau în așteptare) la un curs. Regula e impusă de un index unic parțial în SQLite.
3. **Perioada de înscriere.** Studentul se poate înscrie sau anula doar între `enrollmentOpensAt` și `enrollmentClosesAt`, inclusiv capetele. În afara perioadei, serverul răspunde `409 enrollment_window_closed`. Administratorul poate anula și în afara perioadei.
4. **Ordinea listei de așteptare.** Locul eliberat merge la cea mai veche înscriere în așteptare (FIFO, după `id`).
5. **Capacitatea nu scade sub ocupare.** Administratorul nu poate seta o capacitate mai mică decât numărul de studenți înscriși (`409 capacity_below_active`). O capacitate mai mare promovează automat studenți de pe lista de așteptare.

## Fluxul cu stări: înscrierea

```
              loc liber
  (cerere) ─────────────► active ──────────► cancelled
     │                      ▲    anulare          ▲
     │ curs plin            │ promovare           │ anulare
     └──────────────► waitlisted ─────────────────┘
```

| Din | În | Cine | Condiție |
|---|---|---|---|
| (nou) | `active` | student | perioadă deschisă, există loc liber, nu are deja înscriere deschisă |
| (nou) | `waitlisted` | student | perioadă deschisă, cursul e plin, nu are deja înscriere deschisă |
| `waitlisted` | `active` | sistem | s-a eliberat un loc (anulare sau capacitate mărită) și e primul la rând |
| `active` | `cancelled` | studentul proprietar (în perioadă) sau administratorul | eliberează locul și declanșează promovarea |
| `waitlisted` | `cancelled` | studentul proprietar (în perioadă) sau administratorul | |
| `cancelled` | orice | nimeni | stare finală; o nouă înscriere creează un rând nou |

Tranzițiile permise sunt definite într-un singur loc: `server/src/domain/enrollment-states.js`.

## Fluxuri utilizator și criterii de acceptare

### F1. Studentul se înscrie la un curs

- Dat fiind un student autentificat și un curs cu perioada deschisă și locuri libere, când apasă „Înscrie-te”, atunci primește statutul „Înscris”, iar numărul de locuri libere scade cu 1.
- Dacă cursul e plin, atunci intră pe lista de așteptare și vede poziția (de exemplu „Pe lista de așteptare, locul 3”).
- Dacă încearcă a doua oară, serverul răspunde `409 already_enrolled` și nu creează un rând nou.
- Dacă perioada e închisă, butonul e dezactivat, iar serverul refuză oricum cererea cu `409 enrollment_window_closed`.

### F2. Studentul își anulează înscrierea și locul trece la următorul

- Dat fiind un student înscris activ și alți studenți în așteptare, când anulează din „Înscrierile mele”, atunci înscrierea lui devine „Anulat”, iar primul student din așteptare devine „Înscris”.
- Serverul creează o notificare pentru studentul promovat și o trimite către serviciul extern.
- Un student nu poate anula înscrierea altcuiva: serverul răspunde `404`, ca să nu dezvăluie că înscrierea există.

### F3. Administratorul gestionează un curs

- Administratorul creează un curs cu cod unic, titlu, departament, credite, capacitate și perioadă. Datele invalide primesc `400` cu numele câmpului.
- Modifică capacitatea. Dacă o mărește, studenții din așteptare primesc locurile libere. Dacă o micșorează sub ocupare, primește `409 capacity_below_active`.
- Vede lista studenților înscriși și pe cei din așteptare, în ordine.

### F4. Administratorul vede rapoarte

- Raportul arată, pentru fiecare curs, capacitatea, înscrierile active, așteptarea, anulările, gradul de ocupare și dacă înscrierile sunt deschise, plus totaluri și starea notificărilor.

### F5. Căutare, filtrare, ordonare și paginare

- Catalogul se poate filtra după text (titlu sau cod), departament și „doar cu înscrieri deschise”.
- Se poate ordona după titlu, cod, locuri libere, credite sau termen, crescător ori descrescător.
- Rezultatele vin pe pagini de câte 12 (maxim 50). Parametrii invalizi sau repetați primesc `400 invalid_query`.

## Integrarea externă

Serviciul de notificări are un contract HTTP simplu: `POST /notifications` cu antetul `Idempotency-Key` și corpul `{ idempotencyKey, type, userId, enrollmentId, course }`. Răspunde `202` la prima livrare și `200 duplicate` la retrimiterea aceleiași chei. Backend-ul aplică timeout, cel mult 3 încercări cu pauză crescătoare și nu reîncearcă erorile permanente (4xx, cu excepția 408 și 429). Detalii în `docs/architecture.md`.

## Volum și sarcină

10.000 de studenți sintetici, 300 de cursuri, aproximativ 14.000 de înscrieri. Profilul de test are 100 de utilizatori activi. Obiectivul este p95 sub 800 ms pentru listare. Detalii și rezultate în `docs/capacity.md`.

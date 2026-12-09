# ADR 003: Token Bearer opac stocat ca hash, nu JWT și nu sesiune cu cookie

- **Stare:** acceptat
- **Responsabil:** Brumaru Răzvan

## Problema

Avem nevoie de autentificare pe server și de roluri care se aplică imediat. Dacă un administrator schimbă rolul unui cont sau cineva iese din cont, următoarea cerere trebuie să reflecte schimbarea.

## Alternative

| Variantă | Observații | Decizie |
|---|---|---|
| JWT semnat | Nu cere căutare în DB, dar revocarea și schimbarea rolului nu se văd până la expirare fără o listă de revocare separată | Respinsă |
| Sesiune cu cookie | Cere protecție CSRF și configurare de cookie | Respinsă |
| Token aleator opac, hash în DB | O interogare în plus per cerere; revocarea și rolul se aplică imediat; fără CSRF | **Aleasă** |

## Decizia

La login se generează 32 de octeți aleatori (`base64url`, 43 de caractere). Clientul primește tokenul o singură dată, iar în DB stă doar SHA-256-ul lui. Middleware-ul acceptă doar `Authorization: Bearer <token>`, verifică expirarea și revocarea, apoi reîncarcă utilizatorul la fiecare cerere. Rolul este citit din DB, iar valorile trimise de client în corp sunt ignorate.

## Teste

`server/tests/auth.test.js`: antete greșite, token necunoscut, expirare exactă, revocare la logout, același mesaj pentru parolă greșită și pentru cont inexistent, tokenul nu e salvat în clar.

## Limite

Fiecare cerere autentificată face două interogări (token și utilizator). Testul de încărcare arată că aceste interogări contribuie la costul de CPU per cerere, vezi ADR 002.

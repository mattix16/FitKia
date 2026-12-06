# Pulizia dei prodotti di marca: piano di implementazione

**Spec:** `docs/superpowers/specs/2026-12-06-pulizia-prodotti-marca-design.md`

**Architecture:** regole pure in `scripts/lib/dictionary.mjs` (`unifyBrands`, `stripPackaging`, `isForeignName`, `formLabel`), applicate da `tidyRows`; il file si ripassa con
`npm run build:dictionary -- src/data/foods-it.tsv`. Nessun cambiamento all'app.

## Global Constraints

- Gli id (`off-<codice>`) e l'ordine delle righe tenute non cambiano. Il ripasso è idempotente.
- `node --test` resta tutto verde (parte da 550 verdi dopo `npm ci`).
- Commit in italiano, solo dopo la conferma di Mattia.

### Task 1: `stripPackaging` e `cleanProductName`
- [ ] Test RED in `test/dictionary-build.test.js` con gli esempi della spec; [ ] implementazione; [ ] verde.

### Task 2: `unifyBrands`
- [ ] Test RED (grafie, parentesi, alias, frequenza, parità); [ ] implementazione; [ ] verde.

### Task 3: lingue e forme
- [ ] Test RED per le nuove parole di `isForeignName` e per `formLabel` su legumi e cereali; [ ] implementazione; [ ] verde.

### Task 4: `tidyRows`, rapporto e ripasso
- [ ] `tidyRows` chiama `unifyBrands` e `stripPackaging`, conta `brandsUnified` e `namesTrimmed`; idempotenza provata;
- [ ] `build-dictionary.mjs` scrive i nuovi conteggi (ripasso e rigenerazione);
- [ ] ripasso del file vero; `node --test` completo; ricerche a mano.

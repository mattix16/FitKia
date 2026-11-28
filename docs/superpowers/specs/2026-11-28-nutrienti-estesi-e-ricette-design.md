# Scaletta «indietro», nutrienti estesi (schema 3) e ricette (design doc, 2026-11-28)

Richiesta del proprietario, in tre fasi da fare **in ordine, una alla volta**: (1) la chiusura gerarchica del foglio alimenti con Esc e tasto Indietro, più una ✕ nell'alimento scelto; (2) fibre, grassi saturi, sale e zuccheri con un nuovo schema dei dati; (3) le ricette con più ingredienti e il peso dopo la cottura. Questo documento dice cosa si è deciso e perché. La Fase 1 è nel commit `79f293f`; la Fase 2 qui sotto; la Fase 3 si aggiunge in fondo quando è fatta.

## Regole che valgono per tutte le fasi

- Il nucleo resta puro: `nutrition.js`, `validation.js`, `log.js`, `data/foods.js` non toccano `document`, `window` né `localStorage`. Il DOM sta in `src/ui/*`, lo storage solo in `storage.js`.
- Ogni logica nuova nasce da un test che prima fallisce (`node:test` + `node:assert/strict`); la validazione nuova restituisce `{ ok, errors, value }`.
- Un dato che manca non è zero. Una voce del diario è uno **snapshot immutabile**: ciò che si cambia dopo (un alimento, una ricetta) non tocca i giorni passati.

## Fase 1: «indietro» a scaletta (fatta)

- `foodSheetBack` (puro, `router.js`) decide il passo: alimento scelto aperto → lo scarta e torna all'elenco con la ricerca intatta; altrimenti ricerca scritta → la svuota; altrimenti chiude il foglio. Lo stesso passo serve a Esc, alla ✕, al tasto Indietro di Android (Capacitor) e a quello del browser.
- Nel browser il tasto Indietro passa da una voce di cronologia messa all'apertura del foglio (`ui/backGuard.js`, `history.pushState` + `popstate`), così «indietro» non esce dalla pagina con il foglio aperto.
- Toccare la riga apre il dettaglio, il «+» aggiunge subito la porzione proposta (con «Annulla»): sono due pulsanti separati. La ✕ dell'alimento scelto sostituisce «Annulla modifica».

## Fase 2: fibre, grassi saturi, sale e zuccheri

### Perché

Il diario conta solo calorie e tre macro. Chi segue la fibra o il sale non ha dove scriverli, e il dizionario grande (Open Food Facts) li ha già. Il rischio vero non è non averli: è **mostrare uno zero dove non si sa**. Per questo i quattro valori sono facoltativi e «non so» e «0» restano due cose diverse in ogni strato.

### Contratto dei dati (schema 3)

| Dove | Cosa |
| --- | --- |
| `config.js` | `SCHEMA_VERSION = 3`; `EXTENDED_NUTRIENTS` (`fiberG` Fibre 1 dec., `satFatG` Grassi saturi 1, `saltG` Sale 2, `sugarsG` Zuccheri 1) e `EXTENDED_KEYS`, derivato |
| alimento (`per100g`) | `{ kcal, protein, carbs, fat }` + i quattro **opzionali**, grammi per 100 g, ognuno tra 0 e 100 |
| voce del diario | lo snapshot ha i valori noti, già scalati sui grammi (`scaleEntry`); i preferiti ne conservano una copia |
| `nutrition.js` | `isKnownAmount`, `isPer100Amount`, `roundTo`, `pickExtended` (solo i noti e validi), `saltGFromSodiumMg` = `(sodiumMg / 1000) × 2,5` (null se il sodio manca), `extendedMismatches` / `isPlausibleFood` (coerenza), `nutrientsFor` (porzione con i noti) |
| `log.js` | `sumExtended` / `mealExtendedTotals` / `dayExtendedTotals` → per ogni valore `{ value, knownCount, totalCount }` |
| `validation.js` | `validateCustomFood` legge i quattro campi facoltativi (vuoto = sconosciuto), con errore per campo; il backup (whitelist, tutto o niente) li conserva e scarta quelli rovinati |
| `storage.js` | `MIGRATIONS[2] = data => data`: passo 2 → 3 esplicito e deterministico, con un test che lo blocca (se un giorno cambia la forma, qualcuno deve riscriverlo) |
| TSV `foods-it.tsv` | formato `v2` = le 9 colonne + fibre, saturi, sale, zuccheri (vuoto = sconosciuto); `v1` ancora valido; la `v2` si scrive solo se almeno una riga ha un valore |

Coerenza (scarta il singolo valore, non l'alimento): ogni valore tra 0 e 100 g su 100 g; con le fibre proteine + carboidrati + grassi + fibre ≤ 100,5 g; saturi ≤ grassi + 0,5; zuccheri ≤ carboidrati + 0,5 (la tolleranza è l'arrotondamento delle etichette). Nel modulo «alimento tuo» l'errore compare sul campo.

### Cosa si vede

- **Home**: sotto i macro una riga chiusa «Dettagli» (un `<details>`, 48 px, un tocco). Aperta: Fibre, Grassi saturi, Sale, Zuccheri del giorno. Ogni riga è la somma dei soli alimenti che riportano il dato; se sono meno di tutti dice quanti: «Fibre 14 g · 6 alimenti su 9». Se nessuno lo riporta: «—» (a chi ascolta «nessun dato»), mai «0 g». Niente rosso, niente barre, **nessun obiettivo** (sugli zuccheri non se ne forza uno). Solo la lista si riscrive: il `<details>` resta aperto o chiuso come l'ha lasciato chi guarda.
- **Foglio alimenti**: sotto kcal e macro dell'anteprima una riga con i soli nuovi valori noti della porzione («Fibre 3,5 g · Sale 1,2 g»), che sparisce se non ce n'è nessuno; le voci non si spezzano tra numero e unità. Vale anche modificando una voce (si scala coi grammi).
- **Alimento tuo**: dopo i grassi, una sezione chiusa «Altri valori (facoltativi)» con i quattro campi («se sull'etichetta non ci sono, lasciali vuoti»). Un errore là dentro apre la sezione da solo.
- **Vecchi dati**: dati e backup v1 e v2 si leggono come prima; nei dettagli compare «—». Una versione più vecchia dell'app che trova dati v3 non li butta (i campi sono opzionali).

### Decisioni prese (rulings)

1. **Assente = sconosciuto**, non `null` e non `0`, in ogni strato (dizionario, voce, somma, schermata). `0` è un dato.
2. **Nessun obiettivo e nessun avviso** per i quattro valori: non abbiamo i target dell'utente e un rosso sugli zuccheri sarebbe un consiglio medico non richiesto.
3. **Copertura solo se parziale**: «6 alimenti su 9» compare quando `knownCount < totalCount`; se tutti hanno il dato il totale parla da solo.
4. **Sale a due decimali**, gli altri a uno: il sale di una porzione è spesso sotto il grammo.
5. **Il file TSV consegnato resta `v1`**: rigenerarlo dall'esportazione (1,5 GB) rifà il dizionario da capo e perderebbe la pulizia a mano del 27/11/2026. La pipeline e l'indice sono pronti (e provati con file `v2`), ma i 75.431 prodotti non hanno ancora i quattro valori: riempirli è un lavoro a parte, che chi lo fa deve ripetere la pulizia.
6. **Nessun valore CREA inventato** nel dizionario curato: `foods.js` accetta i campi e un test li controlla, ma finché una voce non ha una fonte verificata resta senza (si vedrà «—»). Compilare i primi 60-80 alimenti base è un passo graduale, voce per voce, con la fonte.
7. **Le colonne del sale sono facoltative nella pipeline** (`salt_100g` oppure `sodium_100g` × 2,5): un'esportazione senza non rompe la generazione.
8. **I controlli incrociati del modulo** (saturi ≤ grassi, zuccheri ≤ carboidrati, fibre) scattano solo se kcal e macro sono già validi, così l'utente non vede due errori per un solo sbaglio.
9. **Il passo 2 → 3 è identità, ma esplicito**: una migrazione che non c'è è una migrazione dimenticata; qui c'è, ha un test e un commento sul perché non cambia nulla.

### Verifica

- Test: 479 verdi (`node --test`), di cui i nuovi su nutrienti, migrazione, validazione, backup, dizionario `v1`/`v2`, indice, formattazione e markup della Home.
- Nel browser (375 px, chiaro e scuro): Home con voci vecchie e nuove (copertura giusta), giorno con soli dati vecchi (solo «—»), «Dettagli» che resta aperto dopo un aggiornamento, modulo con errore che riapre «Altri valori», alimento salvato a schema 3 con riga dei valori nell'anteprima e dopo la modifica dei grammi.

### Aperto

- Riempire i quattro valori nel dizionario grande (rigenerare dall'esportazione o integrare per codice a barre) e nei primi alimenti base del dizionario curato.
- La deduplica della pulizia non fonde i valori nutrizionali estesi di una riga scartata con quelli della riga tenuta.
- `foodFromEntry` (Recenti dal diario) ricostruisce i valori per 100 g dallo snapshot: per porzioni molto piccole il sale può scostarsi di un centesimo dal valore vero.

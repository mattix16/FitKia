# Scaletta «indietro», nutrienti estesi (schema 3) e ricette (design doc, 2026-11-28)

Richiesta del proprietario, in tre fasi da fare **in ordine, una alla volta**: (1) la chiusura gerarchica del foglio alimenti con Esc e tasto Indietro, più una ✕ nell'alimento scelto; (2) fibre, grassi saturi, sale e zuccheri con un nuovo schema dei dati; (3) le ricette con più ingredienti e il peso dopo la cottura. Questo documento dice cosa si è deciso e perché. La Fase 1 è nel commit `79f293f`, la Fase 2 nel `d19f36c`; la Fase 3 è in fondo.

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

## Fase 3: ricette con più ingredienti e peso dopo la cottura

### Perché

Una ricetta («pasta e olio») non si pesa cruda: la pasta in cottura assorbe acqua, la carne ne perde, e il peso del crudo non dice quanto pesa ciò che si mangia. Per questo il **peso totale dopo la cottura è obbligatorio** e i valori per 100 g si calcolano su quel peso. Esempio: 80 g di pasta (282 kcal) + 10 g di olio (88 kcal) sono 90 g di crudo che diventano 220 g di piatto → 168 kcal per 100 g; con 2 porzioni, «1 porzione» = 110 g = 185 kcal.

### Contratto dei dati (nessun nuovo schema)

Una ricetta è un **alimento tuo** con due campi facoltativi in più: `portions` e `recipe`. Dati e backup di prima si leggono uguali, quindi `SCHEMA_VERSION` resta 3.

| Dove | Cosa |
| --- | --- |
| `config.js` | `LIMITS.recipe`: al massimo 20 ingredienti, peso dopo la cottura da 10 a 10.000 g, porzioni intere da 1 a 50; `BACKUP.maxPortions = 10` |
| alimento tuo | `{ id, name, per100g, custom: true, portions?, recipe? }`. `per100g` è un **valore derivato** (due decimali), ricalcolato a ogni salvataggio: ricerca, «+», Recenti e backup lo leggono come per ogni altro alimento. `portions` = `[{ label: '1 porzione', grams: peso cotto ÷ porzioni }]`, solo se si dichiarano le porzioni. `recipe` = `{ cookedWeightG, servings?, ingredients }` |
| ingrediente | una fotografia come la voce del diario, senza `id`: `{ foodId, name, grams, kcal, protein, carbs, fat, + i nuovi valori noti }`, già scalata sui grammi usati |
| `recipes.js` (nuovo, puro) | `makeIngredient`, `ingredientAsFood` (cambia i grammi di un ingrediente già salvato senza ripartire dal dizionario), `computeRecipe(ingredienti, pesoCotto)` → `{ rawWeightG, cookedWeightG, totals, extended, per100g }` o `null`, `recipePortions`, `normalizeRecipe` (lettura dal disco) |
| `validation.js` | `validateRecipe(raw, nomiUsati, quantiAlimentiTuoi)` → `{ ok, errors, value }` con errori per campo (`name`, `ingredients`, `cookedWeightG`, `servings`); `readCookedWeight` e `readServings` (le stesse regole servono all'anteprima in diretta); backup: `cleanPortions` e `cleanRecipe`, whitelist e «tutto o niente» come il resto |
| `data/foods.js` | `makeCustomFood({ name, per100g, portions, recipe }, id)`; `normalizeCustomFoods` conserva porzioni e ricetta (una ricetta rovinata si perde, l'alimento resta usabile col suo `per100g`) |
| `store.js` | `updateCustomFood(id, value)`: un solo `setState`, quindi un solo salvataggio e un solo «Annulla» |
| `router.js` | `foodSheetBack` conosce la scelta di un ingrediente: `close-picker`, `show-add`, `clear-search`, `show-recipe`, `close-panel` |
| diario | aggiungere una ricetta a un pasto crea una **voce normale** (valori scalati sui grammi, nessun riferimento alla ricetta): una modifica successiva non tocca i giorni passati, e un backup non ne porta traccia |

Coerenza: per una ricetta contano solo le **masse** (100 g di piatto non contengono più di 100 g di nutrienti): kcal ≤ 900, proteine + carboidrati + grassi (+ fibre) ≤ 100,5 g, ogni nuovo valore ≤ 100. Un peso dopo la cottura troppo basso rompe proprio queste masse, e l'errore compare sul campo del peso. La coerenza fine (saturi sotto i grassi, 4P+4C+9G) è già stata controllata sugli alimenti da cui vengono gli ingredienti.

Nuovi valori (fibre, saturi, sale, zuccheri): la ricetta li salva **solo se li conoscono tutti gli ingredienti**, perché una somma parziale riportata a 100 g sembrerebbe intera. Il riepilogo dice cosa non si salva: «Non salvo: fibre (noto in 1 ingrediente su 3), sale (nessun dato)».

### Cosa si vede

- **Ricetta** è una pillola nell'intestazione del foglio alimenti («Riprendi ricetta» se c'è una bozza). Apre una **terza vista** dello stesso foglio (Aggiungi, Pasto, Ricetta): un solo `<dialog>` e una sola scaletta «indietro».
- **Ingredienti**: «Aggiungi un ingrediente» riporta alla ricerca di sempre, con la barra «Torna alla ricetta» in basso. Si sceglie, si scrivono i grammi, «Aggiungi alla ricetta»; anche il «+» della riga aggiunge alla ricetta. Mentre si sceglie, «Preferiti» e «Copia da ieri» sono nascosti, i Recenti no. Ogni ingrediente ha le sue kcal, un campo dei grammi modificabile e una ✕.
- **Riepilogo in diretta**: «Per 100 g di piatto finito», kcal e macro, i nuovi valori noti, «90 g di ingredienti → 220 g di piatto finito · 1 porzione = 110 g». Senza un peso valido mostra solo il crudo e chiede «Scrivi il peso dopo la cottura»: nessun «per 100 g» inventato.
- **Dopo il salvataggio** la ricetta compare nella ricerca (con «ricetta» accanto al nome), nei Recenti dopo il primo uso, tra «I tuoi alimenti» e nel backup, ed è pronta da aggiungere al pasto come ogni alimento. «Modifica ricetta» nel dettaglio la riapre; «Annulla» la riporta com'era.
- **Bozza**: una ricetta nuova a metà resta in memoria (non su disco) finché non si salva o non si svuota («Svuota la ricetta», con «Annulla»): chiudendo e riaprendo il foglio si riprende. La modifica di una ricetta salvata, invece, si butta uscendo dalla vista; se c'era una bozza nuova, torna intatta.
- **Indietro** (Esc, Android, browser): alimento scelto → elenco → ricerca → (se si sceglieva un ingrediente) ricetta → foglio.

### Decisioni prese (rulings)

1. **Peso dopo la cottura obbligatorio, mai stimato**: è l'unico dato che l'app non può sapere. Senza, niente ricetta.
2. **Nessuno schema nuovo**: `recipe` e `portions` sono campi facoltativi; costo se sbagliato: una migrazione futura.
3. **`per100g` derivato e salvato**: il resto dell'app non sa cosa sia una ricetta; la fonte vera è `recipe`. Costo: due copie dello stesso dato, allineate da un'unica funzione (`computeRecipe`, chiamata solo da `validateRecipe`).
4. **Ingredienti come fotografie**, non riferimenti: se l'alimento d'origine cambia o sparisce, la ricetta resta com'era. Costo: modificare un alimento non aggiorna le ricette che lo usano.
5. **Coerenza sulle sole masse** e **nuovi valori solo se completi** (vedi sopra).
6. **Porzioni facoltative**, intere da 1 a 50: «1 porzione» = peso cotto ÷ porzioni (un decimale), da 1 a 2000 g come una voce del diario (con meno porzioni di così: «Una porzione non può superare i 2000 g», errore sul campo); senza, l'app propone 100 g come per ogni alimento.
7. **Un tetto comune di 50 alimenti tuoi** (ricette comprese), 20 ingredienti per ricetta e 10 porzioni per alimento nel backup: i file costruiti ad arte non gonfiano la memoria.
8. **Una terza vista nel foglio, non un secondo dialog sovrapposto**: una sola scaletta «indietro»; scegliere un ingrediente è la vista Aggiungi con un flag `picking`. `recipePanel.js` non importa `foodPanel.js` (si parlano con callback).
9. **Bozza**: la nuova resta in memoria, la modifica si butta, la bozza messa in disparte durante una modifica torna intatta.
10. **Il «+» durante la scelta aggiunge alla ricetta**, non al pasto; Preferiti e «Copia da ieri» si nascondono (non hanno senso lì).
11. **Spazi non divisibili** dentro ogni voce delle righe di valori (`noBreak`): su uno schermo stretto non resta una «g» da sola.
12. **Una ricetta dentro un'altra** è possibile (la si cerca come ingrediente): è una fotografia per valori, quindi innocua; non si è aggiunto un divieto.

### Verifica

- Test: 550 verdi (`node --test`). I nuovi coprono `recipes.js`, `validateRecipe` (errori per campo, peso troppo basso, tetti), il backup (andata e ritorno, ricetta rovinata → file rifiutato, chiavi sconosciute e `__proto__`), `makeCustomFood`, `updateCustomFood`, la scaletta `foodSheetBack`, il markup della vista Ricetta e le righe e il riepilogo di `recipePanel.js`. Il markup è stato anche rotto a mano in 9 punti mirati di `index.html`: tutti scoperti dai test.
- Nel browser (375 px, chiaro e scuro, tastiera aperta a 430 px di altezza): ricetta creata (80 g di pasta + 10 g di olio, 220 g, 2 porzioni → 168 kcal per 100 g, «1 porzione» = 110 g = 185 kcal), nome doppio rifiutato, aggiunta al pasto come voce normale (nessuna chiave `recipe`), ricetta trovata in ricerca, Recenti e «I tuoi alimenti», modifica (olio 20 g → 208,18 kcal per 100 g) con il diario invariato e «Annulla» che la riporta com'era, bozza che sopravvive alla chiusura del foglio, bozza in disparte durante la modifica, tetto di 20 ingredienti, ricetta cancellata mentre la si modifica (si salva come nuova), backup esportato e riletto identico, scaletta «indietro» durante la scelta di un ingrediente.

### Aperto

- Il messaggio «Non salvo: … (nessun dato)» è lungo quando nessun ingrediente conosce i nuovi valori, cioè quasi sempre finché il dizionario non li ha (vedi la Fase 2).
- Lo stato vuoto della ricerca non parla delle ricette: si scoprono dalla pillola in alto.
- Una ricetta non si aggiorna da sola se cambia un alimento che usa (ingredienti = fotografie): si riapre e si rifà l'ingrediente.

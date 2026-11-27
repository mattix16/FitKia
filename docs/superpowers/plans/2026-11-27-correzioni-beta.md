# Correzioni dal Beta Testing Report: piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** correggere i 18 svantaggi del report dei tester (refusi, valori ambigui, porzioni, primo avvio, frasi naturali, contenuti, dettagli del pannello, giorni passati, codice a barre) senza peggiorare i 15 vantaggi.

**Architecture:** logica nuova in moduli puri e provati (`spelling.js`, `portions.js`, `parseQuery` in `searchText.js`, regole di pulizia in `scripts/lib/dictionary.mjs`); `foodIndex.js` e il Worker imparano `suggest`; `foodPanel.js` orchestra (correzione, quantità, avviso);
le regole sui dati si applicano con il ripasso già esistente di `foods-it.tsv`.

**Tech Stack:** JavaScript ES modules senza bundler, `node:test`, Worker, Tailwind compilato in `app.css`.

**Spec:** `docs/superpowers/specs/2026-11-27-correzioni-beta-design.md`

## Global Constraints

- Refusi: parole di almeno 4 lettere; 1 errore fino a 7 lettere, 2 da 8 (`maxDistanceFor`); si confrontano le radici (`stemWord`); a parità vince la parola più frequente. Si corregge SOLO se il dizionario curato non trova nulla per il testo scritto e la correzione trova qualcosa;
  il testo scritto è una parola vera (`isRealQuery`, `FIX_RATIO = 3`) se trova prodotti e il testo corretto ne trova meno di 3 volte tanti: «expresso» (24 prodotti) contro «espresso» (113) è un refuso, «mila» (1296) contro «mela» (1570) no. «Cerca «…»» forza il testo scritto finché il testo non cambia.
  (Misurato il 27/11 sui dati: la soglia «più di 3 prodotti» del primo progetto lasciava senza correzione «mozarella» (15), «expresso» (24) e «parmiggiana» (23).)
- Forme dei prodotti ambigui: nomi che COMINCIANO con `caffe`, `espresso`, `te` (tè) o `cappuccino` (parole senza accento); caffè, espresso e tè: sotto 25 kcal per 100 g `(preparato)`, da 250 a 480 `(in polvere)`; cappuccino: sotto 150 `(preparato)`, da 250 a 480 `(in polvere)`.
  Mai se il nome ha già una parola di forma (polvere, solubile, istantaneo, liofilizzato, macinato, grani, chicchi, cialde, capsule, pronto, bevanda, preparato, bustine, filtro, freddo, lattina, liquido...). Non si usa `the` (è l'articolo inglese di «The Protein Deal»).
- Porzioni: etichetta «Porzione tipica»; una porzione dichiarata sopra il doppio di quella tipica si sostituisce con la tipica; senza famiglia nota resta 100 g. Il «+» resta immediato.
- Quantità nella ricerca: `grams` solo da numero + unità (g, gr, grammi, kg, hg, etto/etti, ml, cl, dl, l) tra 1 e `LIMITS.grams.max`; `count` da un numero 1-20 davanti a parole o da un articolo (un, uno, una); i numeri dentro i nomi («No.24», «n. 5») e i codici a barre non si toccano.
- Giorni passati: acqua, integratori e peso scrivono sul giorno aperto (`getViewedDay()`); il peso del profilo cambia solo se quella pesata è la più recente.
- `foodIndex.js`, `searchText.js`, `spelling.js`, `portions.js` restano puri (niente DOM, niente storage). `storage.js` non si tocca; `validation.js`, `store.js`, `log.js` sì, solo per questi punti.
- Tutto in italiano (testi, commenti, messaggi). Node dalla shell dell'agente: prefisso PATH di fnm (`/c/Users/matti/AppData/Roaming/fnm/node-versions/v26.13.1/installation`). I file con CRLF: Edit li rispetta, gli script devono rilevarlo.
  Server di prova: `py -I serve.py <cartella> 5173` (da ricreare nella scratchpad), pannello integrato con `tabId` esplicito, schermo 375×812.
- Niente commit senza che tu lo chieda: si propongono alla fine. `npm run build:css` per ultimo; `node --test` parte da 320 verdi e deve restare tutto verde.
- Non si toccano: `android/app/capacitor.build.gradle`, `android/capacitor.settings.gradle`, `.claude/launch.json`.

## Review Focus

1. Le marche vere non si «correggono»: «mulino», «barilla», «kinder», «esselunga» danno gli stessi risultati di prima e nessun avviso; «mila» (la marca) non diventa «mela». → Task 1 (test e browser).
2. Tempi: la ricerca resta sotto i 100 ms di mediana; il percorso dei refusi (vocabolario del dizionario grande) sotto i 250 ms nel caso peggiore. → Task 1, nel test di tempo.
3. Il ripasso con le etichette è idempotente: la seconda volta non cambia nulla e un nome non riceve due etichette. → Task 2.
4. Giorno passato: l'acqua, gli integratori e il peso vanno sul giorno aperto, mai su oggi; annullare e ripristinare non cambia giorno; il peso del profilo non torna indietro scrivendo una pesata vecchia. → Task 8.
5. Numeri dentro i nomi e codici a barre: «rigatoni no 24», «spaghetti n 5» e 13 cifre non vengono scambiati per quantità. → Task 5.

---

### Task 1: Refusi: `spelling.js`, suggerimenti, avviso «Forse cercavi»

**Files:**
- Create: `src/data/spelling.js`, `test/spelling.test.js`
- Modify: `src/data/foods.js` (`suggestQuery`), `src/data/foodIndex.js` (`suggest`), `src/data/bigDictionary.js` (`answerRequest`, il lato Worker/locale, `suggest`), `src/ui/foodPanel.js`, `index.html`
- Test: `test/spelling.test.js`, `test/foods.test.js`, `test/foodIndex.test.js`, `test/bigDictionary.test.js`, `test/markup.test.js`

**Interfaces:**
- Produces: `editDistance(a, b, max) → number` (`max + 1` se supera `max`); `createSpeller(entries: Iterable<[string, number]>) → { correct(word) → { word, distance } | null }` (`entries` = parola e peso);
  `correctQuery(query, speller) → { text, changes: { from, to }[] } | null`; `suggestQuery(query, customFoods = []) → { text, changes } | null` (foods.js, sincrona); `index.suggest(query) → { text, changes } | null`;
  `answerRequest(index, { type: 'suggest', query })`; `bigDictionary.suggest(query) → { text, changes } | null` (null anche se il Worker cade). Nel pannello: `#food-suggest` (tra `#food-add-view` e `#food-brands`), stato `suggestion` (`{ from, to }` o null) e `forceRaw` (testo che si vuole cercare com'è).

- [ ] **Step 1: test del modulo (RED)** in `test/spelling.test.js`.
  - `editDistance: sostituzione, inserimento, cancellazione e scambio di lettere vicine valgono 1`: `('banana','bananna')`, `('pomodori','pomodorri')`, `('espresso','expresso')`, `('lasagne','lasange')` (scambio), `('kinder','kindar')` → 1; `('casa','casa')` → 0; `('', 'ab')` → 2.
  - `editDistance: si ferma oltre il tetto`: `('abcdef','uvwxyz',2)` → 3.
  - `createSpeller: corregge con la parola più vicina e, a parità, più usata`: lessico `[['banana',10],['banane',5],['mela',8],['pollo',20],['polpo',2],['mozzarella',30]]`: `correct('bananna')` → `{ word: 'banana', distance: 1 }`; `correct('polo')` → `pollo`; `correct('mozarella')` → `mozzarella`.
  - `createSpeller: una parola già nel lessico non si corregge, e nemmeno le corte o con cifre`: `correct('banane')`, `correct('bananas')`? (radice `banan`: nota → null), `correct('mel')`, `correct('b4nana')`, `correct('xyz')` → `null`; una parola senza nulla di vicino (`correct('zzzzzz')`) → `null`.
  - `createSpeller: due errori solo dalle 8 lettere`: lessico `[['tiramisu',9]]`: `correct('tiramissuu')` (10 lettere, 2 errori) → `tiramisu`; lessico `[['banana',9]]`: `correct('bnnana')` (6 lettere, 2 errori) → `null`.
  - `createSpeller: mostra la forma più vicina a ciò che si è scritto`: lessico `[['pomodoro',9],['pomodori',5]]`: `correct('pomodorri').word` → `pomodori`. Lessico con accento `[['tiramisù',4]]`: `correct('tiramissu').word` → `tiramisù`.
  - `correctQuery: corregge solo le parole sconosciute e lascia stare le altre, le parole di servizio e i numeri`: `correctQuery('petto di polo', speller)` → `{ text: 'petto di pollo', changes: [{ from: 'polo', to: 'pollo' }] }` (lessico con `petto`); `correctQuery('pasta 80', …)` → `null` se `pasta` è nota; `correctQuery('', …)` → `null`.
- [ ] **Step 2: eseguire `node --test test/spelling.test.js`.** Atteso: FAIL (modulo mancante).
- [ ] **Step 3: implementare `src/data/spelling.js`.** `editDistance` = Damerau-Levenshtein con scambio (distanza «stringa ottimale»), con uscita anticipata quando la riga supera `max`. `createSpeller(entries)`: piega ogni parola con `foldText`, la riduce con `stemWord`, tiene per radice il peso totale e le forme
  (piegata → { mostrata: la parola com'era scritta in minuscolo, peso }); `correct(word)`: la parola piegata deve avere almeno 4 lettere e nessuna cifra; se la sua radice è già una radice del lessico → `null`; altrimenti tra le radici con lunghezza entro `±k` sceglie quella con
  distanza minima (≤ `k` = `maxDistanceFor(lunghezza della parola)`: 1 fino a 7 lettere, 2 da 8), poi peso maggiore, poi ordine alfabetico; la forma mostrata è quella con distanza minima dalla parola scritta, poi peso maggiore. `correctQuery(query, speller)`: per ogni parola di `wordsOf(query)` che non è una parola di servizio
  (`FILLER_WORDS`), prova `speller.correct`; senza correzioni → `null`; il testo è il giro di parole unito da uno spazio.
- [ ] **Step 4: eseguire il file.** Atteso: PASS.
- [ ] **Step 5: test sul dizionario curato (RED)** in `test/foods.test.js`. `suggestQuery: i refusi del report portano alla voce giusta`: tabella `[refuso, testo corretto, id della prima voce di matchFoods(testo corretto)]` con almeno: `bananna → banana`, `pomodorri → pomodori`, `lasange → lasagne`, `tiramissu → tiramisù`,
  `expresso → espresso`, `mozarella → mozzarella`, `parmiggiana → parmigiana`, `hamburgher → hamburger`, `petto di polo → petto di pollo`, `biscoti → biscotti`, `nutela → nutella`, `cappuccio → cappuccino`, `spaghetti alla carbonarra → spaghetti alla carbonara`, `fiorentina`-simili e altri fino a 25 casi
  (gli id attesi si leggono dal dizionario: ogni riga deve avere un'unica risposta sensata; si scartano i casi dove il dizionario non ha la voce). `suggestQuery: ciò che già si trova non si corregge` (`pasta`, `mela`, `uova`, `caffe`, `nutella` → `null`);
  `suggestQuery: senza nulla di vicino non inventa` (`xkqzv`, `qqqqq` → `null`); `suggestQuery: i tuoi alimenti entrano nel lessico` (un alimento tuo «Torta della nonna Tilde» → `tortta della nonna` → `torta della nonna`); `suggestQuery: il testo corretto deve trovare qualcosa` (nessun risultato → `null`).
- [ ] **Step 6: eseguire `node --test test/foods.test.js`.** Atteso: i test nuovi FAIL. **Step 7: implementare `suggestQuery` in `foods.js`:** lessico = parole di nome, alias ed etichette dei tipi di ogni voce (peso 1 per ogni uso; le voci tue pesano come le altre), costruito una volta per elenco di nomi tuoi (cache sull'impronta dei nomi);
  `suggestQuery` = `correctQuery` e poi verifica che `matchFoods(text, …)` trovi qualcosa, altrimenti `null`. Rieseguire: PASS.
- [ ] **Step 8: test dell'indice (RED)** in `test/foodIndex.test.js`: indice piccolo (mozzarella ×6 prodotti di marche diverse, `Mozarella` ×1, pomodori ×4, kinder ×5): `suggest('mozzarela')` → `{ text: 'mozzarella', changes: [{ from: 'mozzarela', to: 'mozzarella' }] }` (vince la parola più frequente, non `mozarella`);
  `suggest('kinder')` → `null`; `suggest('zzzzzz')` → `null`; `suggest('pomodorri')` → `pomodori`; una query già trovata → `null`; il testo corretto senza risultati → `null`; `suggest('')` → `null`. File vero: `suggest('pomodorri')`, `suggest('tiramissu')` e `suggest('bananna')` danno una correzione che trova almeno un prodotto;
  `suggest('mulino')` → `null`. Tempo: nel test di tempo esistente un `suggest` (anche il primo, che costruisce il vocabolario) risponde in meno di 250 ms. **Step 9:** implementare `suggest(query)` in `foodIndex.js`: lessico costruito alla prima chiamata dalle stringhe già pronte (`hay`: parole di almeno 3 lettere, peso = prodotti che le contengono),
  `correctQuery` e verifica con `search(text, { limit: 0 }).total > 0`. Rieseguire: PASS.
- [ ] **Step 10: test del client (RED)** in `test/bigDictionary.test.js`: `answerRequest: suggest` (come `index.suggest`); `createBigDictionary: suggest passa dal Worker e dà null se il Worker cade` (come gli altri). **Step 11:** `case 'suggest'` in `answerRequest`; nel lato Worker/locale un metodo `suggest`; `bigDictionary.suggest(query)` con la stessa gestione degli errori di `search` (`lose()`), senza segnare `failed`. Rieseguire: PASS.
- [ ] **Step 12: markup (RED)** in `test/markup.test.js`: `'food-suggest'` tra `'food-add-view'` e `'food-brands'`. **Step 13: `index.html`** (prima di `#food-brands`): `<p id="food-suggest" aria-live="polite" class="hidden text-sm text-muted"></p>`.
  **Step 14: `foodPanel.js`.** Costante `RAW_BRAND_LIMIT = 3`; stato `suggestion` e `forceRaw`. In `showResults()` (la variabile `query` parte da `text`, così il Task 5 la cambia in una riga): dopo i risultati curati, se si cerca, non ce ne sono e `forceRaw !== text`:
  `fix = suggestQuery(query, customFoods())`; se c'è, si conta `bigDictionary.search(query, { limit: 0 }).total` sul testo scritto: se è `<= RAW_BRAND_LIMIT` (o il dizionario non c'è) si usa `fix.text` per i curati e per `bigQuery`, altrimenti si lascia com'è. Dopo `loadBigPage`, se non c'è correzione, né curati né prodotti di marca,
  stato `ready` e `forceRaw !== text`: `bigDictionary.suggest(query)`; se c'è, `bigQuery` = il testo corretto, si azzerano `bigResults`/`bigTotal`, stato `loading`, ridisegno e `loadBigPage(token)` (il gettone resta quello della ricerca). `renderSuggestion()` (chiamata da `renderResults`): nascosto senza `suggestion`; altrimenti
  «Forse cercavi «<b>testo corretto</b>»?» e un `<button type="button" data-raw-search>` «Cerca «testo scritto»» (testi sempre con `esc`). Il clic su `[data-raw-search]` imposta `forceRaw = valore del campo` e richiama `showResults()`. Scrivere altro cambia il testo: la correzione torna attiva.
- [ ] **Step 15: browser** (server di prova, 375×812, profilo di prova): `pomodorri`, `tiramissu`, `bananna`, `expresso`, `mozarella`, `parmiggiana`, `lasange`, `petto di polo`: avviso «Forse cercavi…» e risultati giusti in cima; il tasto «Cerca «…»» mostra i risultati del testo scritto; riscrivere riattiva la correzione;
  `mulino`, `barilla`, `kinder`, `esselunga`, `nutella`, `caffe`: nessun avviso, risultati invariati; `zzzzzz`: «Nessun risultato» senza avviso; console senza errori. **Step 16: `node --test`.** Atteso: `# fail 0`.

### Task 2: Prodotti ambigui e righe uguali

**Files:**
- Modify: `scripts/lib/dictionary.mjs` (`formLabel`, `tidyRows`), `scripts/build-dictionary.mjs` (riepilogo e rapporto), `src/data/foodIndex.js` (righe «nome = marca»), `src/ui/foodPanel.js` (kcal per 100 g sulle righe uguali), `src/data/foods-it.tsv`, `src/data/foods-it.meta.json`, `readme.md`, `src/data/LICENSE-OFF.md`
- Test: `test/dictionary-build.test.js`, `test/foodIndex.test.js`, `test/foods-it-data.test.js`, `test/build-dictionary-script.test.js`

**Interfaces:**
- Consumes: `tidyRows(rows) → { rows, removed, brandsCleared }` (esistente).
- Produces: `formLabel(name, kcal) → 'preparato' | 'in polvere' | null` (esportata); `tidyRows` restituisce anche `labelled` (quante righe hanno ricevuto un'etichetta) e applica `formLabel` aggiungendo `(<forma>)` al nome (solo se il nome resta entro `MAX_NAME`), PRIMA del controllo dei doppioni;
  poi riordina le righe con etichetta nei posti che occupano: prima `preparato`, poi `in polvere`, a parità l'ordine di prima. Rapporto del costruttore: `tidied` invariato, nuovo `labelled`; `foods-it.meta.json`: `tidy.labelled` (cumulativo nel ripasso).

- [ ] **Step 1: test (RED)** in `test/dictionary-build.test.js`.
  - `formLabel: preparato e in polvere secondo le kcal`: `('Caffè', 1)` → `'preparato'`; `('Caffe tostato classico', 397)` → `'in polvere'`; `('Espresso 100% arabica', 397)` → `'in polvere'`; `('Tè verde biologico', 1)` → `'preparato'`; `('Tè al limone', 395)` → `'in polvere'`; `('Cappuccino', 80)` → `'preparato'`; `('Cappuccino', 382)` → `'in polvere'`.
  - `formLabel: niente etichetta fuori dalle regole`: `('Caffè', 100)` e `('Caffè', 200)` → `null`; `('Espresso', 502)` e `('Caffè &Nougatine', 582)` → `null` (sopra 480); `('Caffe vaniglia nocciola', 219)` → `null`; `('Cioccolato fondente con caffè', 550)` → `null` (non comincia con la famiglia);
    `('The Protein Deal', 393)` → `null`; `('Caffè solubile', 301)`, `('Caffè Istantaneo', 1)`, `('Caffè in capsule', 1)`, `('Caffè macinato per moka', 397)`, `('Caffè liquido', 423)`, `('Caffè (preparato)', 1)` → `null` (il nome ha già una forma).
  - `tidyRows: aggiunge la forma al nome, una volta sola`: due righe `Caffè` (1 e 397 kcal, stessa marca) restano due righe «Caffè (preparato)» e «Caffè (in polvere)» (non sono doppioni) con `labelled` 2; ripassando il risultato `labelled` è 0 e le righe sono uguali.
  - `tidyRows: le righe con etichetta si riordinano nei loro posti`: ordine in ingresso `[Caffè 397 (A), Pasta 350, Caffè 1 (B), Latte 46]` → in uscita `[Caffè (preparato) B, Pasta, Caffè (in polvere) A, Latte]` (le altre righe non si muovono).
  - Il costruttore: `report.labelled` e (con `max` piccolo) la pulizia viene prima del tetto.
- [ ] **Step 2: eseguire il file.** Atteso: i nuovi FAIL e i `deepEqual` del rapporto da aggiornare con `labelled`. **Step 3: implementare** `formLabel` (primo parola del nome piegata: `caffe`, `espresso`, `te`, `cappuccino`; parole di forma piegate come nei vincoli; soglie dei vincoli) e l'uso in `tidyRows`; `build-dictionary.mjs`: riga di riepilogo e `tidy.labelled` in `retidy` e nel rapporto. Rieseguire: PASS.
- [ ] **Step 4: ripasso dei dati.** Eseguire `npm run build:dictionary -- src/data/foods-it.tsv`; poi di nuovo: la seconda volta `0` etichette e il file identico byte per byte. Aggiornare `test/foods-it-data.test.js`: invariante `tidied` (immutata), `tidy.labelled > 0`; il file già ripulito ripassato non cambia nulla e nessun nome ha due etichette;
  prima del ripasso il test nuovo fallirebbe (RED: `labelled` > 0 sul file vecchio). Controllo a vista: elencare 15 righe etichettate (caffè, tè, cappuccino) e nessuna è un dolce o un gelato.
- [ ] **Step 5: test dell'indice (RED)** in `test/foodIndex.test.js`: `search: una riga con il nome uguale alla marca non conta come «nome uguale» e scende in fondo`: righe `Granarolo|Granarolo`, `Granarolo Latte intero|Granarolo`, `Yogurt Granarolo|Granarolo` → `names('granarolo')` = `['Granarolo Latte intero', 'Yogurt Granarolo', 'Granarolo']`;
  la riga resta trovabile (`total` 3) e conta nelle marche. File vero: `nutella` ha ancora «Nutella» (marca Ferrero) in cima ai prodotti di marca. **Step 6:** in `search`, una riga con nome piegato uguale alla marca piegata va in `tiers[3]` (prima del controllo `exact`, dopo `exclude` e filtro per marca; non aumenta `exactTotal`). Rieseguire: PASS.
- [ ] **Step 7: pannello.** In `renderResults`, per le righe `big` con la stessa coppia nome + marca (piegata) di un'altra riga mostrata (conteggio sulla lista visibile), sotto la riga delle kcal una riga `<span class="block truncate text-[11px] text-faint">N kcal per 100 g</span>` (N = `per100g.kcal`, `formatInt`).
  Browser: «mozzarella granarolo» mostra le righe uguali con kcal per 100 g diverse; «caffe»: «(preparato)» prima di «(in polvere)». **Step 8:** README («Ripulirlo senza riscaricare» e funzioni), `LICENSE-OFF.md` (punto 3: etichette di forma). **Step 9: `node --test`.** Atteso: `# fail 0`.

### Task 3: Porzioni tipiche per i prodotti senza porzione

**Files:**
- Create: `src/data/portions.js`, `test/portions.test.js`
- Modify: `src/data/bigDictionary.js` (`bigFood`), `test/bigDictionary.test.js`

**Interfaces:**
- Produces: `typicalPortion(name, kcal) → { grams: number, label: string } | null`; `portionFor({ name, kcal, serving }) → { grams, label } | null` = la porzione dichiarata (`{ grams: serving, label: '1 porzione' }`) se `serving > 0` e non supera il doppio della tipica della sua famiglia (se ce n'è una),
  altrimenti la tipica, altrimenti `null`. `bigFood` usa `portionFor` e mette `portions: [porzione]` quando non è `null`.

- [ ] **Step 1: test (RED)** in `test/portions.test.js`. Famiglie e regole (parole del nome piegate; `kcal` per 100 g; prima regola che vale), etichetta «Porzione tipica» salvo dove scritto:
  - pasta secca (`pasta`, `spaghetti`, `penne`, `fusilli`, `rigatoni`, `farfalle`, `maccheroni`, `linguine`, `bucatini`, `paccheri`, `orecchiette`, `conchiglie`, `ditalini`, `tagliatelle`, `casarecce`, `trofie`, `fettuccine`, `gemelli`, `cavatappi`; 300-400 kcal) → 80 g;
    ripiena (`tortellini`, `ravioli`, `agnolotti`, `cappelletti`, `tortelli`) → 125 g; `gnocchi` → 150 g;
  - riso e cereali in chicco (`riso`, `farro`, `couscous`, `cous cous`, `quinoa`, `bulgur`, `miglio`, `orzo perlato`; 300-400 kcal) → 80 g;
  - `fette biscottate` → 30 g; biscotti e simili (`biscotti`, `biscotto`, `frollini`, `cookies`, `wafer`, `savoiardi`; da 350 kcal) → 30 g; `crackers`, `grissini`, `taralli`, `gallette` (da 350 kcal) → 30 g; cereali da colazione (`cereali`, `muesli`, `corn flakes`, `granola`, `fiocchi`; da 300 kcal) → 30 g; `barretta`/`barrette` (da 300 kcal) → 30 g;
  - `merendina`, `plumcake`, `brioche`, `cornetto`, `croissant`, `muffin` (da 300 kcal) → 40 g; `pane`, `pancarre`, `panino` (200-350 kcal) → 50 g; `piadina`, `focaccia` → 80 g;
  - `yogurt`/`yoghurt` → 125 g (etichetta «1 vasetto»); `latte` come prima parola (fino a 80 kcal, senza `polvere`, `condensato`, `cioccolato`) → 200 g; bevande vegetali (`bevanda` + `soia`/`avena`/`mandorla`/`riso`; fino a 80 kcal) → 200 g;
  - formaggi: `mozzarella`, `burrata` → 125 g; stagionati e generici (`parmigiano`, `grana`, `pecorino`, `asiago`, `fontina`, `emmental`, `provolone`, `gorgonzola`, `taleggio`, `caciocavallo`, `groviera`, `gouda`, `cheddar`, `scamorza`, `formaggio`) → 50 g;
  - salumi (`prosciutto`, `salame`, `mortadella`, `bresaola`, `speck`, `coppa`, `pancetta`, `affettato`) → 50 g; `tonno`, `sgombro` → 80 g; frutta secca (`noci`, `mandorle`, `nocciole`, `arachidi`, `pistacchi`, `anacardi`; da 400 kcal) → 30 g; legumi (`lenticchie`, `ceci`, `fagioli`, `piselli`): da 250 kcal → 50 g, 60-150 kcal → 150 g;
  - cioccolato (`cioccolato`, `fondente`, `tavoletta`; da 450 kcal, senza `crema`, `spalmabile`, `bevanda`) → 25 g; snack salati (`patatine`, `chips`, `pringles`, `popcorn`; da 450 kcal) → 30 g; `olio` (da 800 kcal) → 10 g; `burro`, `margarina` (da 600 kcal) → 10 g; `miele`, `marmellata`, `confettura` → 20 g; `crema` + `nocciole` o `spalmabile` → 15 g; `maionese`, `ketchup` → 15 g; `pesto` (da 250 kcal) → 30 g;
    `zuppa`, `minestra`, `minestrone`, `vellutata`, `passato` (20-120 kcal) → 250 g; `succo`, `succhi`, `bibita`, `aranciata`, `limonata` (fino a 80 kcal) → 200 g; `birra` → 330 g; `uova`/`uovo` (120-170 kcal) → 60 g (etichetta «1 uovo»).
  - Casi: `('Spaghetti N. 12', 356)` → 80; `('De Cecco Spaghetti Nr. 12', 351)` → 80; `('Fette biscottate integrali', 387)` → 30; `('Biscotti Pan di Stelle', 440)` → 30; `('Yogurt greco bianco', 59)` → 125; `('Prosciutto cotto', 120)` → 50; `('Tortellini al prosciutto', 260)` → 125; `('Spaghetti', 130)` → `null` (cotti: nessuna regola);
    `('Granarolo', 47)` → `null`; `('Nutella', 539)` → `null`. `portionFor`: `{ name: 'De Cecco Spaghetti Nr. 12', kcal: 351, serving: 200 }` → 80 «Porzione tipica»; `{ …, serving: 100 }` → 100 «1 porzione» (non supera il doppio); `{ name: 'Penne Rigate N°73', kcal: 359, serving: 175 }` → 80; `{ name: 'Pesto Rosso', kcal: 329, serving: 200 }` → 30 (famiglia pesto, 200 > 60);
    `{ name: 'Eldorada', kcal: 479, serving: 130 }` → 130 «1 porzione» (nessuna famiglia); `{ name: 'Mozzarella', kcal: 250, serving: 0 }` → 125; `{ name: 'Qualcosa', kcal: 100, serving: 0 }` → `null`. In `test/bigDictionary.test.js`: `bigFood` con porzione dichiarata credibile, con porzione assurda (sostituita), senza porzione ma con famiglia (porzione tipica), senza famiglia (nessuna `portions`).
- [ ] **Step 2: eseguire `node --test test/portions.test.js test/bigDictionary.test.js`.** Atteso: FAIL. **Step 3: implementare `portions.js`:** tabella di regole `{ words (tutte parole intere, anche «cous cous» come due parole di fila), exclude?, minKcal?, maxKcal?, grams, label? }` valutata nell'ordine scritto; le regole sono dati,
  non codice sparso. `bigFood` usa `portionFor({ name, kcal: per100g.kcal, serving })`. Rieseguire: PASS.
- [ ] **Step 4: copertura sul file vero** (nel test `test/portions.test.js`, con `foods-it.tsv`): tra le righe senza porzione dichiarata, la quota che riceve una porzione tipica è almeno il 35% (soglia da fissare dopo la prima misura, senza abbassarla per far passare un errore); per una campionatura di 40 righe (le prime 5 di otto famiglie) la porzione tipica è sensata (controllo a vista, annotato nel registro).
- [ ] **Step 5: browser**: «spaghetti» (De Cecco: porzione tipica 80 g), «fette biscottate» (30 g, non 100 g), «mozzarella», «yogurt»: la riga dice «Porzione tipica · 80 g · N kcal», il «+» aggiunge quella; un prodotto senza famiglia resta «100 g». **Step 6: `node --test`.** Atteso: `# fail 0`.

### Task 4: Primo avvio: scroll, peso iniziale, errori che spariscono

**Files:**
- Modify: `src/main.js`, `src/store.js` (`createProfile`), `src/ui/forms.js` (`clearFixedErrors`, `watchFieldErrors`), `src/ui/onboarding.js`, `src/ui/settings.js` e gli altri moduli che usano `showFieldErrors`, `src/validation.js` (messaggio del sesso)
- Test: `test/store.test.js`, `test/validation.test.js`, `test/forms.test.js`

**Interfaces:**
- Produces: `createProfile(profile)` in `store.js` (profilo normalizzato e prima pesata di oggi, un solo `setState`); `clearFixedErrors(form, errors)` (toglie testo e `aria-invalid` ai campi che avevano un errore e ora non l'hanno; non ne mostra di nuovi) e `watchFieldErrors(form, validate)` (a ogni `input` e `change` del modulo
  esegue `validate(Object.fromEntries(new FormData(form)))` e chiama `clearFixedErrors` con i suoi `errors`) in `ui/forms.js`.

- [ ] **Step 1: riprodurre nel browser (RED, già visto il 27/11)**: dopo «Salva e inizia» `window.scrollY` = 522 e l'anello è fuori vista; la scheda «Peso» dice «—»; l'errore dell'altezza e del sesso restano dopo la correzione. Controllare anche se cambiando scheda (Home → Progressi → Impostazioni) la pagina resta scorsa: se sì, è lo stesso difetto e si corregge insieme.
- [ ] **Step 2: test (RED).** `test/store.test.js`: `createProfile: salva il profilo e la prima pesata di oggi` (`habits.weight` = `[{ date: oggi, kg }]`, `kg` a 1 decimale, `profile.weightKg` uguale), un solo `setState` (un solo avviso agli ascoltatori). `test/validation.test.js`: il messaggio per il sesso mancante è «Scegli il sesso.» (aggiornare i test che aspettano il vecchio).
  `test/forms.test.js`: `clearFixedErrors` con un modulo finto (`querySelectorAll('p[data-error-for]')`, `querySelector('[name="…"]')`): toglie il testo e mette `aria-invalid="false"` al campo non più in errore, lascia quello ancora in errore, non scrive errori nuovi, non cambia il focus.
- [ ] **Step 3: eseguire i tre file.** Atteso: i nuovi FAIL. **Step 4: implementare.** `createProfile` (come `savePersonalData`: arrotonda il peso a 1 decimale, `addWeight(state.habits, todayKey(), kg)`); `main.js`: `mountOnboarding($('onboarding-form'), createProfile)`;
  in `render`, quando si passa dall'onboarding visibile alla Home (profilo appena comparso) `window.scrollTo(0, 0)`. `forms.js` come da Interfaces; `onboarding.js`: `watchFieldErrors(form, validateProfile)`; lo stesso per i moduli che oggi usano `showFieldErrors` con la loro funzione di validazione. `validation.js`: «Scegli il sesso.». Rieseguire: PASS.
- [ ] **Step 5: browser (GREEN)**: onboarding completo a 375×812: dopo «Inizia» la Home è in cima (`scrollY` 0, anello visibile), «Peso» mostra il peso scritto, il grafico in Progressi ha il primo punto; errori: scrivere 178 toglie «Altezza tra 100 e 250 cm.», scegliere «Maschio» toglie il messaggio del sesso, un campo ancora sbagliato resta in errore;
  nessun errore nuovo compare mentre si scrive. **Step 6: `node --test`.** Atteso: `# fail 0`.

### Task 5: Frasi naturali: articoli, quantità e unità

**Files:**
- Modify: `src/data/searchText.js` (`parseQuery`, articoli tra le parole di servizio), `src/ui/foodPanel.js` (`showResults`, `proposal`)
- Test: `test/searchText.test.js` (se manca, `test/foods.test.js`), `test/foodIndex.test.js`

**Interfaces:**
- Produces: `parseQuery(query) → { text, grams, count }`: `text` = testo ripulito (piegato, senza articoli iniziali, senza quantità); `grams` = numero (grammi equivalenti) o `null`; `count` = numero di pezzi o `null`. `FILLER_WORDS` comprende anche `un`, `uno`, `una`, `il`, `lo`, `la`, `l`, `i`, `gli`, `le`.

- [ ] **Step 1: test (RED).** `parseQuery`: `'una mela'` → `{ text: 'mela', grams: null, count: 1 }`; `'100g di pasta'` → `{ text: 'pasta', grams: 100, count: null }`; `'pasta 80 g'` → `pasta`, 80; `'pasta 80gr'` → 80; `'2 etti di prosciutto'` → `prosciutto`, 200; `'1,5 l acqua'` → `acqua`, 1500;
  `'33 cl coca cola'` → `coca cola`, 330; `'250 ml latte'` → `latte`, 250; `'1 kg di mele'` → `mele`, 1000; `'2 uova'` → `{ text: 'uova', grams: null, count: 2 }`; `'il pane'` → `{ text: 'pane', grams: null, count: null }`; `'caffè'` → `caffe`;
  intatti: `'rigatoni no 24'`, `'spaghetti n 5'`, `'7up'`, `'8000500310427'`, `'80 g'`, `'3'`, `'pane e olio'` (`text` uguale all'ingresso piegato, `grams`/`count` null); `'99999 g pasta'` → `text: 'pasta'`, `grams: null`. `queryTokens('una mela')` → `['mel']`; `queryTokens('la molisana')` → `['molisan']`; `queryTokens('di')` ancora `['di']`.
  Indice: `search('la molisana')` trova gli stessi prodotti di `search('molisana')`.
- [ ] **Step 2: eseguire.** Atteso: FAIL. **Step 3: implementare `parseQuery`** (nell'ordine: piega e comprime gli spazi; cerca la prima quantità `numero + unità` con confini di parola e la toglie; se non c'è, un numero iniziale 1-20 seguito da parole → `count`; toglie articoli e parole di servizio iniziali (restando almeno una parola); un articolo iniziale
  `un`/`uno`/`una` dà `count: 1` se non ce n'è un altro; se dopo la pulizia non resta nessuna parola con lettere, restituisce il testo piegato originale senza quantità) e gli articoli in `FILLER_WORDS`. Rieseguire: PASS.
- [ ] **Step 4: pannello.** `showResults`: `const parsed = parseQuery(text)`, `query = parsed.text` per curati, correzione e prodotti di marca (`bigQuery`), `typedQuantity = { grams, count }` (azzerata a ricerca vuota); il testo grezzo resta per «Crea «…» come alimento tuo». `proposal(food, use)`: se `typedQuantity.grams` → quei grammi, `label: null`;
  se `typedQuantity.count` e l'alimento ha porzioni → `count × (grammi della prima porzione / numero iniziale della sua etichetta, 1 se manca)` arrotondato a 1 decimale, `label: null`; altrimenti come oggi. Browser: `una mela` (la mela, non lo yogurt), `100g di pasta` (righe da 100 g), `pasta 80 g` (80 g), `2 uova` (120 g), `2 etti di prosciutto` (200 g), `rigatoni no 24` e `spaghetti n 5` come prima; il «+» aggiunge i grammi scritti nella riga. **Step 5: `node --test`.** Atteso: `# fail 0`.

### Task 6: Contenuti e sinonimi

**Files:**
- Modify: `src/data/foods.js` (alias, voci nuove, `matchedAlias` in `matchFoods`), `src/ui/foodPanel.js` (riga), `test/fixtures/food-ids.json` (gli id nuovi, se il test li richiede)
- Test: `test/foods.test.js`

**Interfaces:**
- Produces: `matchFoods` restituisce, per una voce trovata tramite un alias (non tramite il nome), una copia con `matchedAlias` (l'alias con la prima lettera maiuscola); mai per i nomi; i gruppi con tipo trovato restano con `matchedVariantId`.

- [ ] **Step 1: ricerca dei valori** (fonte e data nei commenti delle voci): voci dei fast food (McDonald's: Big Mac, Cheeseburger, Hamburger, McChicken, Filet-O-Fish, McNuggets 6 pezzi, patatine medie; un panino di Burger King se la tabella ufficiale è leggibile) dalle tabelle nutrizionali pubblicate dalle catene (WebFetch), per 100 g con la porzione in grammi;
  «Insalata di pasta» (alias «pasta fredda») da una tabella CREA/USDA o da una ricetta standard calcolata sugli ingredienti. Ogni valore passa il test di plausibilità del dizionario. Se una tabella ufficiale non è leggibile, la voce non entra (si annota nel registro).
- [ ] **Step 2: test (RED)** in `test/foods.test.js`: `matchFoods` con la query → prima voce (id) e `matchedAlias`: `nutella` → `crema-nocciole`, «Nutella»; `rughetta` → `rucola`, «Rughetta»; `chiara d'uovo` → `albume`; `carne trita` → `macinato-manzo`; `french fries` → `patatine-fritte`; `granoturco` → `mais-dolce`;
  `the` e `thè` → `te` (prima di `estathe-limone`); `supplì` → `suppli` e `arancino` non è tra le prime; `pasta fredda` → `insalata-pasta`; `big mac` e `mcdonalds` → le voci nuove; `coca cola` → `cola` con alias «Coca cola»; `mela` → `matchedAlias` assente; `fiordilatte` → `mozzarella` con «Fiordilatte».
  Ogni id nuovo è unico e le voci passano i test di plausibilità esistenti; gli id vecchi non cambiano.
- [ ] **Step 3: eseguire `node --test test/foods.test.js`.** Atteso: FAIL. **Step 4: implementare.** `matchTier` restituisce anche quale testo ha corrisposto (nome o alias) e `matchFoods` mette `matchedAlias` solo quando ha corrisposto un alias e non il nome (anche dentro i gruppi: alias del tipo o del gruppo);
  alias nuovi: `rughetta` (Rucola), `chiara`, `chiara d'uovo` (Albume), `carne trita`, `carne macinata` (Macinato di manzo), `french fries`, `patate fritte` (Patatine fritte), `granoturco`, `granturco` (Mais dolce), `the`, `thè` (Tè senza zucchero), `the freddo`, `thè freddo` (Tè freddo); `supplì` esce da Arancino al ragù;
  voci nuove dal Step 1. Rieseguire: PASS.
- [ ] **Step 5: riga nel pannello:** accanto al nome, `<span class="text-muted"> · alias</span>` quando c'è `matchedAlias` e non `matchedVariantId` (con `esc`). Browser: «nutella» → «Crema di nocciole e cacao · Nutella», «coca cola», «supplì», «the», «rughetta», «big mac», «pasta fredda». **Step 6: `node --test`.** Atteso: `# fail 0`.

### Task 7: Pannello: Invio nei grammi, ricerca, alimento tuo, righe compatte, virgola e sigle

**Files:**
- Modify: `src/ui/foodPanel.js`, `src/ui/format.js` (`formatGrams`, `describeTargets`), `src/store.js` (`addCustomFood` restituisce l'alimento), `src/styles/input.css`, `app.css` (generato), `index.html` (legenda, se serve)
- Test: `test/format.test.js`, `test/store.test.js`, `test/markup.test.js`

**Interfaces:**
- Produces: `formatGrams(n)` (it-IT, al massimo 1 decimale: `6.8` → «6,8», `3` → «3»); `describeTargets` scrive «1.780 kcal · proteine 144 g · carboidrati 160 g · grassi 59 g»; `addCustomFood(value)` restituisce l'alimento creato.

- [ ] **Step 1: test (RED).** `formatGrams(6.8)` → «6,8», `formatGrams(3)` → «3», `formatGrams(120)` → «120», `formatGrams(37.55)` → «37,6»; `describeTargets` nel nuovo formato (aggiornare il test esistente); `addCustomFood` restituisce `{ id, name, per100g, custom: true }` e lo stato lo contiene.
- [ ] **Step 2: eseguire.** Atteso: FAIL. **Step 3: implementare** `formatGrams`, `describeTargets`, `addCustomFood`. Rieseguire: PASS.
- [ ] **Step 4: pannello.** (a) `showPreview`: «92 kcal · Prot. 6,8 g · Carb. 9,8 g · Gras. 3 g» con `formatGrams`; lo stesso per i grammi in `servingText` e nelle voci già aggiunte (`e.grams`), nel titolo dei messaggi «Annulla» e dove i grammi sono mostrati. (b) Invio in `#food-grams`: `keydown` Enter → `preventDefault` e, se `#food-add` non è disabilitato, `click()`.
  (c) `#food-search`: `focus` seleziona tutto il testo (`select()`), così scrivere sostituisce; il testo resta dopo il «+». (d) Alimento tuo: dopo `addCustomFood(value)` si azzera il modulo, si chiude il riquadro, `$('food-search').value = nome`, `showResults()` e poi `selected = alimento`, `showPicker({ title, food, grams: 100 })`,
  messaggio ««Nome» creato» con «Annulla» (elimina l'alimento e chiude il picker). (e) CSS: `#food-dialog .eating-button` con `px-4 py-2.5` (resta ≥ 44 px di bersaglio), poi `npm run build:css`. (f) Test `markup` se si aggiungono id.
- [ ] **Step 5: browser**: Invio nei grammi aggiunge (e non aggiunge se i grammi non sono validi); dopo il «+» il testo resta e toccando il campo si seleziona; «Crea alimento»: dopo «Salva alimento» il picker si apre sul nuovo alimento con il messaggio, «Aggiungi» lo mette nel pasto, «Annulla» lo elimina;
  virgola ovunque («P 6,8» non c'è più, «Prot. 6,8 g»); righe più basse (contare le righe visibili a 375×812 con e senza tastiera finta: più di prima) e bersagli ≥ 44 px. **Step 6: `node --test`, `npm run build:css`.** Atteso: `# fail 0`.

### Task 8: Giorni passati e riepilogo

**Files:**
- Modify: `src/store.js` (`addWater`, `toggleSupplement`, `logWeight`), `src/habits.js` (se serve), `src/ui/water.js`, `src/ui/supplements.js`, `src/ui/weight.js`, `src/ui/diary.js`, `src/ui/dashboard.js` (barre dei macro, chiamate con il giorno), `src/ui/format.js` (`formatWeekdayShort`), `src/ui/history.js`, `src/backup.js` (`describeBackup`), `index.html` (striscia in Progressi)
- Test: `test/store.test.js`, `test/habits.test.js`, `test/format.test.js`, `test/backup.test.js`

**Interfaces:**
- Produces: `addWater(ml, date = getViewedDay())`, `toggleSupplement(id, date = getViewedDay())`, `logWeight(kg, date = getViewedDay())` (la pesata va sul giorno; `profile.weightKg` cambia solo se `date` non è precedente all'ultima pesata); `formatWeekdayShort(key)` → «Lu», «Ma», «Me», «Gi», «Ve», «Sa», «Do»;
  `describeBackup` con i plurali («1 giorno di diario», «1 peso», «1 alimento personale», «1 pasto preferito»).

- [ ] **Step 1: test (RED).** Store: con `viewedDay` = ieri, `addWater(250)` scrive su ieri e non su oggi; `addWater(250, oggi)` scrive su oggi; `toggleSupplement` come sopra; `logWeight(80, ieri)` aggiunge la pesata di ieri e NON cambia il peso del profilo se oggi c'è una pesata più recente; `logWeight(80)` senza `viewedDay` si comporta come oggi.
  Format: `formatWeekdayShort` per sette giorni consecutivi → `['Lu','Ma','Me','Gi','Ve','Sa','Do']` in ordine; martedì e mercoledì diversi. Backup: `describeBackup` con 1 e con 2 elementi per ogni voce.
- [ ] **Step 2: eseguire.** Atteso: FAIL. **Step 3: implementare** store e formattatori. `dashboard.js`: l'azione acqua del «prossimo passo» (solo oggi) passa `todayKey()` esplicito. Rieseguire: PASS.
- [ ] **Step 4: interfaccia.** `renderWater`, `renderSupplements` e la scheda del peso leggono il giorno aperto (`state.viewedDay ?? oggi`); su un giorno passato i titoli dicono il giorno («Acqua · giovedì 26 novembre», aria-label «Acqua di giovedì 26 novembre») e in Progressi compare la striscia «Stai modificando <giorno>» con «Torna a oggi»
  (stessa grafica e stesso comportamento di quella in Home: `setViewedDay(null)`). Barre dei macro: oltre il 100% la barra e il numero sono in rosso (`bg-danger`, `text-danger`; la larghezza resta al 100%); `aria-valuenow` può superare `aria-valuemax`. La striscia dei 7 giorni usa `formatWeekdayShort`.
- [ ] **Step 5: browser**: aprire ieri da Progressi → Home mostra la striscia; in Progressi «+250 ml» scrive su ieri (Home di oggi non cambia), il peso scritto va sul giorno aperto; «Torna a oggi» ripristina oggi; «Carboidrati 265 / 187 g» con barra e numero rossi; la striscia dice «Ma» e «Me»; il riepilogo del backup con 1 elemento è al singolare.
  **Step 6: `node --test`, `npm run build:css`.** Atteso: `# fail 0`.

### Task 9: Codice a barre scritto o incollato

**Files:**
- Create: `src/data/barcode.js`, `test/barcode.test.js`
- Modify: `src/data/bigDictionary.js` (`byCode`), `src/ui/foodPanel.js`
- Test: `test/barcode.test.js`, `test/bigDictionary.test.js`

**Interfaces:**
- Produces: `barcodeOf(text) → string | null` (toglie spazi e trattini; 8, 12, 13 o 14 cifre, altrimenti `null`); `isValidBarcode(code) → boolean` (cifra di controllo GS1); `bigDictionary.byCode(code) → alimento | null` (con `answerRequest` `byCode`, già presente).
  La fotocamera NON fa parte di questo compito: serve la tua scelta (permesso CAMERA nel manifest Android).

- [ ] **Step 1: test (RED).** `barcodeOf('8000500310427')` → quel codice; `'8000 5003 10427'` e `'8000500-310427'` → lo stesso; `'12345'` → `null`; `'abc'` → `null`; 13 cifre con lettere → `null`. `isValidBarcode`: `'8000500415573'` (Nutella), `'8076800195057'` (Barilla), `'80052760'` (Kinder Bueno, EAN-8), `'5449000214911'` (Coca-Cola) → `true`
  (verificare la cifra di controllo con l'algoritmo GS1 nel test stesso); ultima cifra cambiata → `false`. `bigDictionary.byCode`: con un indice finto trova e non trova; con il Worker che cade → `null`.
- [ ] **Step 2: eseguire.** Atteso: FAIL. **Step 3: implementare** `barcode.js` e `bigDictionary.byCode`. **Step 4: pannello.** In `showResults`, se `barcodeOf(text)` non è `null`: niente ricerca per nome; se `isValidBarcode` è falso la riga dice «Il codice non è valido: controlla le cifre»; se è valido si cerca con `byCode`:
  trovato → una riga (come le altre, con «+»), non trovato → «Nessun prodotto con questo codice: puoi aggiungerlo come alimento tuo». Browser con un codice del file e uno inventato. **Step 5: `node --test`.** Atteso: `# fail 0`.

### Task 10: Chiusura: misure, verifica, documenti, rilettura

**Files:**
- Modify: `docs/superpowers/specs/2026-11-27-correzioni-beta-design.md` (sezione «Risultato»), `readme.md`, memoria (`big-dictionary-pipeline.md` e una nota sul lavoro del report)

- [ ] **Step 1: misure** (Node, scratchpad): mediana e massimo dei tempi di ricerca su un elenco di 40 ricerche (con refusi, con quantità, una lettera), del percorso `suggest`, la quota di prodotti con porzione (dichiarata, tipica, 100 g), il numero di righe etichettate, peso del file; confrontare con i numeri del report (18 ms di mediana, 5,9 MB).
- [ ] **Step 2: verifica nel browser di tutti gli esempi del report** (tabella nel design): i 12 refusi, le 5 frasi, i caffè, le porzioni, il primo avvio, il giorno passato, i dettagli del pannello, temi chiaro e scuro; i vantaggi da proteggere (due tocchi, Annulla, voci curate prima, accenti, Recenti, backup).
- [ ] **Step 3: documenti.** «Risultato» con i numeri veri; README (funzionalità e come si ripassa il dizionario); memoria aggiornata. `npm run build:css` per ultimo e `node --test` intero. `git status`: solo i file di questo lavoro (più i due file Gradle di sempre e `.claude/`, da non toccare).
- [ ] **Step 4: rilettura finale** (da me, perché i subagenti si usano solo su tua richiesta): diff dall'ultimo commit, un controllo per ogni riga del Review Focus, elenco delle decisioni (`Ruling:`) e dei dettagli rimandati.

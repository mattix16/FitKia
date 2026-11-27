# Elenco snello e pulizia del dizionario: piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** una ricerca larga mostra prima prodotti con un nome vero, si restringe per marca con un tocco, e il dizionario perde circa il 5,5% di ridondanza vera.

**Architecture:** `foodIndex.js` (puro) impara l'ordine adattivo dei nomi uguali, il filtro per marca e l'elenco delle marche; `bigDictionary.js` e il Worker li inoltrano; `foodPanel.js` mostra una prima pagina corta e i chip delle marche;
una pulizia pura in `scripts/lib/dictionary.mjs` si applica nel costruttore (prima del tetto) e a un file già generato, senza riscaricare l'esportazione.

**Tech Stack:** JavaScript ES modules senza bundler, `node:test`, Worker, Tailwind compilato in `app.css`.

**Spec:** `docs/superpowers/specs/2026-11-26-elenco-snello-design.md`

## Global Constraints

- Non toccare `storage.js`, `log.js`, `store.js`, `validation.js`. `foodIndex.js` e `searchText.js` restano puri (niente DOM, niente storage).
- Soglie: più di 8 nomi uguali alla ricerca (`MANY_EXACT = 8`); prima pagina di 12 prodotti, poi 40 alla volta; marche con almeno 3 prodotti, al massimo 8 chip, solo se sono almeno 2; doppioni = stesso nome e stessa marca con kcal entro il 10% più 5.
- Nomi stranieri: solo parole francesi e tedesche inequivocabili, niente lettere con dieresi («würstel» e «crêpes» si usano in Italia). Marche finte (azzerate): `yogurt`, `bio`, `burro`, `latte`, `miele`, `contorno`.
- Non si toccano il tetto di 100.000 né le regole di ammissione; il diario (`off-<codice>`) non cambia.
- Tutto in italiano (testi, commenti, messaggi). Node dalla shell dell'agente: prefisso PATH di fnm (`/c/Users/matti/AppData/Roaming/fnm/node-versions/v26.13.1/installation`). I file con CRLF: Edit li rispetta, gli script devono rilevarlo.
  `npm run build:css` per ultimo. Niente commit: si propongono alla fine.

## Review Focus

1. Ricerca di una sola lettera con le marche (`facets`): deve restare veloce (sotto i 250 ms). → Task 1, nel test di tempo esistente.
2. Filtro per marca insieme a `exclude` e alle pagine: le pagine messe in fila danno l'elenco filtrato intero e il totale è quello filtrato. → Task 1.
3. Due tocchi veloci su chip diversi, o scrivere mentre un chip è attivo: vince l'ultima azione, scrivere toglie il filtro. → Task 4 (un gettone nuovo a ogni scelta) e Task 5 (browser).
4. Ripassare due volte il file: la seconda volta non toglie nulla e il file resta identico; senza `foods-it.meta.json` lo script si ferma con un messaggio chiaro. → Task 3.
5. Un prodotto già nel diario che la pulizia toglie dal file: i Recenti restano (ricostruiti dal diario). → Task 5 (browser).

---

### Task 1: Indice: nomi uguali tanti, filtro per marca, marche

**Files:**
- Modify: `src/data/foodIndex.js` (`search`)
- Test: `test/foodIndex.test.js`

**Interfaces:**
- Consumes: `nameKey(text) → string` da `src/data/searchText.js`.
- Produces: `search(query, { limit, offset, exclude, brand, facets }) → { total, items, brands? }`. `brand` = chiave della marca (`nameKey(marca)`): tiene solo quei prodotti, `total` conta solo quelli. `facets` = numero massimo di marche da restituire;
  se manca o è 0 non c'è la proprietà `brands`. `brands: { key: string, label: string, count: number }[]`.

- [ ] **Step 1: scrivere i test (RED)** in `test/foodIndex.test.js`, con due assistenti: `row(code, name, brand, kcal = 100)` = riga del file (colonne: codice, nome, marca, kcal, 1, 1, 1, 0, '') e `build(rows)` = `createFoodIndex` con l'intestazione `#fitkia-foods v1`.
  - `search: i nomi uguali a ciò che si è scritto passano avanti solo se sono pochi`: 8 righe «Yogurt» (marche diverse) più «Yogurt greco · Fage», «Yogurt magro · Fage», «Yogurt al miele · Mila». Con 8: `names(…, { limit: 2 })` = `['Yogurt', 'Yogurt']`.
    Con 9: `limit: 3` = `['Yogurt greco', 'Yogurt magro', 'Yogurt al miele']`, `total` 12, e `items.slice(3)` sono i nove «Yogurt» (non sparisce nulla: cambia l'ordine).
  - `search: brand tiene solo la marca`: cinque yogurt (Mila, Fage, Mila, Mila, Fage): `brand: 'mila'` → i tre di Mila in ordine di file, `total` 3; `limit: 2, offset: 2` → solo il terzo; `brand: 'inesistente'` → `{ total: 0, items: [] }`;
    con `exclude: new Set([nameKey('Yogurt bianco')])` il totale di Mila scende a 2. Le pagine di `limit: 2` messe in fila danno l'elenco filtrato intero.
  - `search: facets`: Mila 5 prodotti, Fage 4, Coop 2, un prodotto senza marca → `facets: 8` dà `[{ key: 'mila', label: 'Mila', count: 5 }, { key: 'fage', label: 'Fage', count: 4 }]` (Coop ne ha meno di 3; senza marca non conta). Senza `facets` la proprietà `brands` non c'è;
    con `brand: 'fage'` le marche sono le stesse; `facets: 1` → solo `mila`; con una marca sola → `[]`; con `exclude` dei nomi di Mila resta solo Fage → `[]`; `search('', { facets: 8 })` = `{ total: 0, items: [], brands: [] }`.
  - File vero: per «yogurt», «latte», «pasta» i primi 12 (`limit: 12, facets: 8`) non hanno nessun prodotto il cui `nameKey(nome)` è la query; le marche sono almeno 2, tutte con `count >= 3`, con etichetta, in ordine di `count` decrescente; «nutella» ha ancora «Nutella» al primo posto.
    Nel test di tempo esistente («le ricerche peggiori») ogni ricerca passa anche `{ facets: 8 }`.
- [ ] **Step 2: eseguire `node --test test/foodIndex.test.js`.** Atteso: i test nuovi FAIL, gli altri PASS.
- [ ] **Step 3: implementare in `search`.** Un solo giro sulle righe come oggi: per ogni riga che passa le parole e `exclude` si calcola se è «nome uguale» (`exact`) e si incrementa `exactTotal` PRIMA del filtro per marca; la chiave della marca è `h.slice(h.indexOf(' | ') + 3).trim()` (si calcola solo se servono `brand` o `facets`);
  con `facets` si conta per chiave e si ricorda la prima riga di ogni marca (`firstAt`); poi si scartano le righe di altre marche e si mettono nelle fasce come prima.
  Dopo il giro, se `exactTotal > MANY_EXACT` (costante locale = 8) le fasce si leggono nell'ordine `[1, 0, 2, 3]`, altrimenti `[0, 1, 2, 3]`; paginazione e totale su quell'ordine. `brands` = marche con `count >= 3`, per `count` decrescente e poi per `firstAt` crescente;
  `[]` se sono meno di 2, altrimenti le prime `facets`; `label` = la marca scritta nella prima riga di quella marca (terzo campo della riga del file).
- [ ] **Step 4: eseguire `node --test`.** Atteso: `# fail 0`.

### Task 2: Client e Worker: marca e marche

**Files:**
- Modify: `src/data/bigDictionary.js` (`answerRequest`, `createBigDictionary().search`, commenti)
- Test: `test/bigDictionary.test.js`

**Interfaces:**
- Consumes: Task 1 `index.search(query, { limit, offset, exclude, brand, facets })`.
- Produces: `answerRequest(index, { type: 'search', query, limit, offset, exclude, brand, facets })`; `bigDictionary.search(query, { limit, offset, exclude, brand, facets }) → { total, foods, brands, failed }` (`brands: []` se l'indice non ne dà e in caso di errore).

- [ ] **Step 1: test (RED).** `answerRequest: marca e marche arrivano all'indice` (stessa risposta di `index.search('…', { brand, facets })`); `createBigDictionary: brand e facets passano e le marche tornano` (con un indice locale di due marche da tre prodotti: `facets: 4` dà le due marche,
  `brand` filtra i `foods`, senza `facets` `brands` è `[]`); aggiornare i due `deepEqual` che oggi aspettano `{ total: 0, foods: [], failed: true }` in `{ total: 0, foods: [], brands: [], failed: true }`.
- [ ] **Step 2: eseguire `node --test test/bigDictionary.test.js`.** Atteso: i test nuovi FAIL.
- [ ] **Step 3: inoltrare `brand` e `facets` in `answerRequest` e in `search`; restituire `brands: brands ?? []`.** Niente altro cambia (il Worker usa già `answerRequest`).
- [ ] **Step 4: eseguire `node --test`.** Atteso: `# fail 0`.

### Task 3: Pulizia del dizionario

**Files:**
- Modify: `scripts/lib/dictionary.mjs`, `scripts/build-dictionary.mjs`, `src/data/foods-it.tsv`, `src/data/foods-it.meta.json`, `src/data/LICENSE-OFF.md`, `readme.md` (sezione del dizionario grande), `docs/superpowers/specs/2026-11-26-dizionario-grande-design.md` (una riga in «Cosa è cambiato»)
- Test: `test/dictionary-build.test.js`, `test/build-dictionary-script.test.js` (nuovo), `test/foods-it-data.test.js`

**Interfaces:**
- Produces (lib): `NOT_A_BRAND: Set<string>` (`yogurt, bio, burro, latte, miele, contorno`, con la normalizzazione di `fold`); `isForeignName(name: string) → boolean`;
  `tidyRows(rows) → { rows, removed: { duplicates: number, foreign: number }, brandsCleared: number }` (righe in ordine di rilevanza, restituisce righe nuove, l'originale non cambia);
  `parseDictionary(text) → Row[]` (rifiuta un'intestazione diversa: «formato del dizionario non riconosciuto») e `formatDictionary(rows) → string`; il rapporto di `createDictionaryBuilder().finish()` ha in più `tidied: { duplicates, foreign }` e `brandsCleared`, e `cut = unique − tidied.duplicates − tidied.foreign − written`.
- Produces (script): `npm run build:dictionary -- src/data/foods-it.tsv` ripassa un dizionario già generato; `foods-it.meta.json` guadagna `counts.tidied` e `tidy: { duplicates, foreign, brandsCleared }` (cumulativi).

- [ ] **Step 1: test della lib (RED)** in `test/dictionary-build.test.js`.
  - `isForeignName`: vero per «Biscuit aux yaourt et miel», «Kinder Schokolade», «Tortellini sans gluten», «Lait d'Avoine sans sucres», «Thunfisch-Salat mit Kichererbsen», «Pâtes Farfalline»; falso per «Würstel di puro suino», «Crêpes», «Müller yogurt zero pistacchio», «Spätzle», «Pasta al pomodoro», «Pane e olio», «Nature».
  - `tidyRows`: sei righe (Nutella·Ferrero 539; «nutella»·«FERRERO» 546; Nutella·Ferrero 300; Nutella·Altra 539; «Biscuit aux yaourt»·Alce Nero 400; «Yogurt greco»·«Yogurt» 60) → restano i codici 1, 3, 4, 6; `removed` = `{ duplicates: 1, foreign: 1 }`; `brandsCleared` 1;
    l'ultima ha `brand: ''` e l'originale è intatto. Catena: kcal 100, 108, 116, 125 (stesso nome e marca) → restano 100 e 125 (si confronta solo con le righe tenute). Ripassare il risultato non toglie nulla (`removed` a zero, `brandsCleared` 0, stesse righe).
  - `parseDictionary`/`formatDictionary`: `formatDictionary(parseDictionary(testo)) === testo` su un testo d'esempio; intestazione sbagliata → errore «formato».
  - Costruttore: tre righe d'esportazione (Pavesini 389 kcal con 67 scansioni; Pavesini 400 kcal con 3; «Biscuit aux yaourt»·Alce Nero con 9) e `max: 2` → `tidied` `{ duplicates: 1, foreign: 1 }`, `written` 1, `cut` 0 (la pulizia sta prima del tetto);
    aggiornare il `deepEqual` del rapporto esistente con `tidied: { duplicates: 0, foreign: 0 }` e `brandsCleared: 0`.
- [ ] **Step 2: test dello script (RED)** in `test/build-dictionary-script.test.js`: con `execFileSync(process.execPath, ['scripts/build-dictionary.mjs', file, '--out', cartella])` su un dizionario di prova in una cartella temporanea (con il suo `foods-it.meta.json` coerente):
  il file perde i doppioni e il rapporto aggiorna `counts.written`, `counts.tidied` e `tidy`; una seconda esecuzione lascia i due file identici byte per byte; senza `foods-it.meta.json` esce con codice 1 e il messaggio cita `foods-it.meta.json`.
- [ ] **Step 3: eseguire i due file di test.** Atteso: FAIL (funzioni e modalità mancanti).
- [ ] **Step 4: implementare la lib.** `isForeignName` con un'espressione regolare di sole parole, senza distinzione di maiuscole: `aux?, avec, sans, pour, des, du, goût, saveur, yaourt, fromage, jambon, poulet, beurre, lait, sucre, fraise, pâtes?, mit, und, ohne, für, käse, joghurt, zucker, schokolade, brot, milch, sahne, hähnchen, nach, von, aus, der, die, das, ein, eine, boisson, céréales, chèvre, bûche, glace, galettes?` tra `\b`.
  `tidyRows`: per ogni riga, nell'ordine: azzera la marca se la sua chiave (`fold`) è in `NOT_A_BRAND` (poi `brandsCleared++`); se `isForeignName` la scarta (`foreign++`); se esiste già una riga tenuta con lo stesso `fold(nome)`, la stessa `fold(marca)` e
  `Math.abs(a − b) <= 0.1 * Math.max(a, b) + 5` la scarta (`duplicates++`); altrimenti la tiene. `finish()` chiama `dedupeAndSort(candidates)` senza tetto, poi `tidyRows`, poi taglia a `max`.
- [ ] **Step 5: implementare lo script.** Se il file di ingresso non è `.gz` e comincia con `#fitkia-foods` (leggere i primi byte, non tutto: l'esportazione pesa 10 GB) si ripassa: `parseDictionary` → `tidyRows` → riscrivere `foods-it.tsv` e aggiornare il rapporto letto da `foods-it.meta.json` nella cartella di uscita
  (`counts.written`, `counts.tidied += …`, `tidy.* += …`); senza rapporto: errore «manca foods-it.meta.json…». Dalla pipeline completa, `counts.tidied` e `tidy` nascono dal rapporto del costruttore. Stampare quante righe ha tolto ogni regola.
- [ ] **Step 6: eseguire i test della lib e dello script.** Atteso: PASS.
- [ ] **Step 7: ripassare il file vero** con `npm run build:dictionary -- src/data/foods-it.tsv`. Atteso: tra 5.200 e 6.000 righe tolte, `written` circa 94.500; una seconda esecuzione: zero righe tolte.
- [ ] **Step 8: test sui dati (RED poi GREEN)** in `test/foods-it-data.test.js`: `tidyRows(parseDictionary(testo))` non toglie e non azzera nulla; la contabilità del rapporto è `unique = written + cut + tidied` (sostituisce il controllo esistente) con `tidied > 0` e `tidy.brandsCleared > 0`; nessuna riga ha come marca una chiave di `NOT_A_BRAND`.
  Eseguire `node --test`: `# fail 0` (i test di `foodIndex` sul file vero devono restare verdi: i prodotti noti sono i più rilevanti del loro gruppo, quindi restano).
- [ ] **Step 9: documenti.** `LICENSE-OFF.md` (punto 3: anche doppioni quasi identici e nomi in altre lingue), `readme.md` («Cosa entra» e come ripassare senza riscaricare), una riga nel design del dizionario grande. Niente numeri inventati: quelli dell'Step 7.

### Task 4: Pannello: chip delle marche, prima pagina corta, filtro

**Files:**
- Modify: `index.html`, `src/ui/foodPanel.js`, `readme.md` (riga delle funzionalità), `app.css` (generato)
- Test: `test/markup.test.js`

**Interfaces:**
- Consumes: Task 2 `bigDictionary.search(query, { limit, offset, exclude, brand, facets }) → { total, foods, brands, failed }`.
- Produces: elemento `#food-brands`; costanti `BIG_FIRST_PAGE = 12`, `BIG_PAGE = 40`, `BRAND_CHIPS = 8`; stato `bigBrand` (chiave o `null`) e `bigBrands`; funzioni `chooseBrand(key)` e `renderBrandChips()`.

- [ ] **Step 1: test (RED):** in `test/markup.test.js` l'elenco dell'ordine nel foglio ha `'food-brands'` tra `'food-add-view'` e `'food-results'`. Eseguire il file: FAIL.
- [ ] **Step 2: `index.html`.** Dopo il blocco `#food-quick`, prima del contenitore dei risultati: `<div id="food-brands" role="group" aria-label="Marche" class="… hidden flex gap-2 overflow-x-auto …">` (riga di chip che scorre di lato, nascosta di partenza).
- [ ] **Step 3: `foodPanel.js`.** Cinque cambiamenti, ognuno con la sua regola:
  - `loadBigPage(token)`: `limit` = `BIG_FIRST_PAGE` per la prima pagina e `BIG_PAGE` dopo; passa `brand: bigBrand ?? undefined`; chiede `facets: BRAND_CHIPS` solo alla prima pagina e allora aggiorna `bigBrands` con `page.brands`.
  - `showResults()` azzera `bigBrand` e `bigBrands` (scrivere toglie il filtro e le marche).
  - `chooseBrand(key)`: `bigBrand` torna a `null` se è la stessa chiave, altrimenti diventa `key`; prende un gettone nuovo (`++searchToken`), svuota `bigResults` e `bigTotal`, stato `'loading'`, ridisegna e carica la prima pagina. Lo chiama il clic su `[data-brand-key]` dentro `#food-brands`.
  - `renderBrandChips()`: un `<button type="button" data-brand-key aria-pressed>` per marca, con classi come le porzioni (`chip shrink-0 whitespace-nowrap !min-h-11 !px-4 !text-sm`), testo «Marca · N»; quello scelto in più `!bg-action !text-on-action`;
    il contenitore è nascosto se non si cerca o se `bigBrands` ha meno di 2 marche (resta visibile mentre carica il filtro).
  - `renderResults()`: con `bigBrand` l'elenco è solo `bigResults` (le voci curate e tue si nascondono, anche il titolo «I tuoi alimenti») e la riga non ripete la marca; il conteggio per «alimento tuo» usa la lunghezza dell'elenco visibile; «Mostra altri» perde il totale (testo `Mostra altri`, `Carico…` mentre arriva).
- [ ] **Step 4: README** (una riga tra le funzionalità: elenco snello e filtro per marca), poi `npm run build:css` e `node --test`. Atteso: `# fail 0`.

### Task 5: Verifica nel browser, numeri e documenti

**Files:**
- Modify: `docs/superpowers/specs/2026-11-26-elenco-snello-design.md` (sezione «Risultato» con i numeri veri)
- Memoria: `big-dictionary-pipeline.md` (una riga sulla pulizia e sul filtro)

- [ ] **Step 1: browser** (server statico fuori dal progetto, pannello integrato con `tabId` esplicito; profilo di prova in `localStorage`). Per «yogurt»: la prima pagina ha 12 prodotti con nomi veri, ci sono chip di marche (nessun chip «Yogurt» né «Bio»), «Mostra altri» senza numero;
  un chip filtra (solo quella marca, nessuna voce curata, righe senza marca), un secondo tocco lo toglie; due chip toccati di fila lasciano l'elenco dell'ultimo; scrivere con un chip attivo toglie il filtro; «Mostra altri» con il filtro aggiunge 40 della stessa marca. Lo stesso per «latte», «pasta», «biscotti»;
  «nutella» resta con «Nutella» in cima. Un prodotto già nel diario e tolto dal file (cercarne uno nei Recenti) compare ancora nei Recenti. Nessun errore in console; il file mancante mostra ancora solo le voci curate.
- [ ] **Step 2: numeri e documenti.** Righe tolte per regola, prodotti finali, dimensione del file (byte e gzip), tempi di ricerca con le marche (dal test di tempo); scriverli nel design. Aggiornare la memoria.
- [ ] **Step 3: `npm run build:css`, `node --test`.** Atteso: `# fail 0`; `git status` mostra solo i file di questo lavoro (più i due file Gradle di sempre, da non toccare).

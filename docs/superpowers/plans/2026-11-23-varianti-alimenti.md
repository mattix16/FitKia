# Tipi degli alimenti (gruppi con varianti): piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Latte, Yogurt, Tonno, Pasta, Riso, Pollo e Pane diventano gruppi con tipi: una riga nella ricerca, il tipo si sceglie con un chip nel picker.

**Architecture:** Dati e funzioni pure stanno in `src/data/foods.js` (niente DOM, niente storage). Il picker in `src/ui/foodPanel.js` registra
sempre un tipo "appiattito" (`variantFood`), quindi `store.js`, `log.js` e la forma del `FoodEntry` non cambiano. Gli id dei tipi sono quelli
che le voci avevano prima: `findFood` li risolve, così Recenti e modifica delle voci già nei diari funzionano senza migrazione.

**Tech Stack:** JavaScript ES modules senza bundler, `node:test`, Tailwind CLI 3 (`app.css` generato e committato), PWA (`sw.js`).

**Spec:** `docs/superpowers/specs/2026-11-23-varianti-alimenti-design.md`

## Global Constraints

- Non toccare `src/storage.js`, `src/log.js`, `src/store.js`, `src/validation.js`; il `FoodEntry` resta `{ id, foodId, name, grams, kcal, protein, carbs, fat }`.
- `src/data/foods.js` non importa nulla di DOM o storage.
- `per100g` resta `{ kcal, protein, carbs, fat }`; gli id dei tipi sono quelli di oggi e non cambiano mai; gli id dei gruppi iniziano con `gruppo-`.
- Nome registrato: `` `${gruppo.name} (${tipo.label})` ``, al massimo 40 caratteri (`LIMITS.customFood.nameMax`).
- Testi in `innerHTML` sempre con `escapeHtml`; id, `data-*` e `aria-*` esistenti invariati.
- Badge dei risultati: `${food.variants.length} tipi`. Porzioni del Latte: `Goccio nel caffè` 30 g, `1 tazza / bicchiere` 200 g.
- Node dalla shell dell'agente: prefisso `$env:PATH = "$env:APPDATA\fnm\node-versions\v26.13.1\installation;$env:PATH"`.
- Niente commit durante il lavoro (si committa solo quando l'utente lo chiede): alla fine si propone il messaggio `feat: ...`.

## Review Focus

- Voce vecchia del diario con `foodId` finito in un gruppo (`pasta`, `latte-ps`): il chip dei Recenti resta, un tocco la riaggiunge con i
  valori del tipo, in modifica ci sono le porzioni del tipo. → test in Task 3.
- "riso": il gruppo Riso viene prima di "Latte · Riso" (un tipo di un altro gruppo non scavalca il gruppo con quel nome). → test in Task 3.
- Alimento personale che si chiama come un gruppo ("Latte di Chiara"): resta primo e si apre senza chip dei tipi. → test in Task 1 e 2.
- Alias del gruppo scritto a metà ("spag"): esce il gruppo Pasta, senza tipo indicato, e si apre sul default. → test in Task 3.
- Cambiare tipo dopo aver scritto i grammi: i grammi restano, porzioni ed evidenziazione seguono il nuovo tipo. → verifica nel browser in Task 4.

---

### Task 1: Funzioni pure dei gruppi e guardia degli id

**Files:**
- Create: `test/fixtures/food-ids.json` (generato dagli id di oggi, PRIMA di toccare i dati)
- Modify: `src/data/foods.js` (`findFood` e nuove funzioni sotto `FOODS`)
- Test: `test/foods.test.js`

**Interfaces:**
- Produces: `hasVariants(food) → boolean`; `resolveFoodVariant(food, variantId?) → { variantId, label, per100g, portions? } | null`;
  `variantFood(food, variantId?) → food` (gruppo → `{ id, name, per100g, portions? }`, alimento semplice o null → lo stesso valore);
  `pickVariant(food, { matchedVariantId?, recentIds? } = {}) → string | null`; `flatFoods(foods = FOODS) → food[]`;
  `findFood(id, customFoods = [])` risolve anche gli id dei tipi, `null` per un id di gruppo.

- [ ] **Step 1:** genera `test/fixtures/food-ids.json` (array degli id di `FOODS`, uno per riga) e, nello scratchpad, `before.json` =
  `{ id: { name, per100g, portions, aliases } }` per il confronto del Task 3.
- [ ] **Step 2: test che falliscono**, con un gruppo finto `latteFinto` (`gruppo-latte-finto`, default `lf-ps`, porzioni del gruppo
  `[{ label: '1 tazza', grams: 200 }]`; tipi `lf-ps` "Parzialmente scremato" 46/3.4/4.9/1.6 e `lf-scremato` "Scremato" 35/3.5/5/0.2 con
  porzioni `[{ label: 'Goccio', grams: 30 }]`):
  - `resolveFoodVariant(latteFinto, 'lf-scremato')` deepEqual `{ variantId: 'lf-scremato', label: 'Scremato', per100g: {35, 3.5, 5, 0.2}, portions: [Goccio 30] }`
  - `resolveFoodVariant(latteFinto).variantId === 'lf-ps'`, idem con `'boh'`; `resolveFoodVariant(latteFinto, 'lf-ps').portions` = porzioni del gruppo; `resolveFoodVariant(banana) === null`
  - `variantFood(latteFinto, 'lf-scremato')` deepEqual `{ id: 'lf-scremato', name: 'Latte (Scremato)', per100g, portions }`; `variantFood(banana, 'x') === banana`
  - `makeEntry(variantFood(latteFinto, 'lf-scremato'), 200)` senza `id` deepEqual `{ foodId: 'lf-scremato', name: 'Latte (Scremato)', grams: 200, kcal: 70, protein: 7, carbs: 10, fat: 0.4 }`
  - `pickVariant`: `{ matchedVariantId: 'lf-scremato', recentIds: ['lf-ps'] }` → `lf-scremato`; `{ recentIds: ['banana', 'lf-scremato'] }` → `lf-scremato`;
    `{ matchedVariantId: 'boh' }` → `lf-ps`; nessuna opzione → `lf-ps`; alimento personale → `null`
  - `flatFoods([banana, latteFinto]).map(f => f.id)` deepEqual `['banana', 'lf-ps', 'lf-scremato']`
  - guardia: ogni id di `food-ids.json` → `findFood(id)` non null; ogni id di `flatFoods()` sta in `food-ids.json` (messaggio: aggiungilo lì)
- [ ] **Step 3:** `node --test test/foods.test.js` → FAIL (export mancanti).
- [ ] **Step 4:** implementa in `foods.js` con dichiarazioni `function` (la mappa `LOGGABLE = new Map(flatFoods().map(f => [f.id, f]))` si
  calcola al caricamento del modulo); `findFood` cerca prima tra i personali, poi in `LOGGABLE`. `portions` solo se definite (niente chiave `undefined`).
- [ ] **Step 5:** `node --test test/foods.test.js` → `# fail 0`.

### Task 2: Ricerca con i gruppi e parole di servizio

**Files:** Modify `src/data/foods.js` (`matchTier`, `matchFoods`; nuove `queryTokens`, `matchGroup`). Test `test/foods.test.js`.

**Interfaces:**
- Consumes: `hasVariants` (Task 1).
- Produces: `matchFoods(query, foods)` con la stessa firma; un gruppo torna una volta, come copia `{ ...gruppo, matchedVariantId }` solo se un
  tipo corrisponde meglio del gruppo stesso.

- [ ] **Step 1: test che falliscono**, con gruppi finti:
  - `matchFoods('latte', [latteFinto])` → un solo risultato, `matchedVariantId === undefined`
  - `matchFoods('latte scremato', [latteFinto])[0].matchedVariantId === 'lf-scremato'`
  - un gruppo finto con il tipo "Soia" e uno con "Avena": `'latte di soia'` e `"latte d'avena"` indicano quei tipi
  - `pastaFinta` (alias `spaghetti`, tipi "Cruda" e "Integrale cruda"): `'spaghetti integrali'` → il tipo Integrale cruda
  - copia: dopo `matchFoods('latte scremato', [latteFinto])`, `'matchedVariantId' in latteFinto === false`
  - `searchFoods('latte', [makeCustomFood 'Latte di Chiara'])` → primo l'alimento personale
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3:** implementa:
  - `FILLER_WORDS = new Set(['di','d','del','dello','della','dei','degli','delle','al','allo','alla','ai','agli','alle','con','e','in'])`;
    `queryTokens(query)`: parole della query senza quelle di servizio (se restano solo quelle si tengono tutte), poi `stemWord`.
  - `matchTier({ name, aliases = [], related = [] }, folded, tokens)`: `related` entra solo nel pool delle parole intere.
  - `matchGroup(group, folded, tokens) → { tier, variantId }`: tier del gruppo; per ogni tipo
    `matchTier({ name: `${group.name} ${v.label}`, aliases: v.aliases, related: group.aliases })`; vince il primo tipo con il tier più
    alto; `variantId` solo se quel tier supera quello del gruppo.
- [ ] **Step 4:** `npm test` → `# fail 0` (i test sui dati di oggi restano verdi: senza le parole di servizio la ricerca è solo più permissiva).

### Task 3: I 7 gruppi nel dizionario

**Files:** Modify `src/data/foods.js` (intestazione; 45 voci → 7 gruppi). Test `test/foods.test.js`.

**Interfaces:**
- Consumes: tutto dai Task 1–2.
- Produces: `gruppo-latte`, `gruppo-yogurt`, `gruppo-tonno`, `gruppo-pasta`, `gruppo-riso`, `gruppo-pollo`, `gruppo-pane`, con tipi,
  etichette e default della tabella della spec.

- [ ] **Step 1: test** (adattati e nuovi; `LOGGABLE = flatFoods()`, `GROUPS = FOODS.filter(hasVariants)`,
  `label = f => f.matchedVariantId ? variantFood(f, f.matchedVariantId).name : f.name`):
  - esistenti sulle voci registrabili: id unici (gruppi + tipi + semplici), nomi unici in `FOODS` e in `LOGGABLE`, almeno 400 voci,
    ben formate (nome ≤ 40), plausibili, alcoliche, porzioni, alias (anche dei tipi)
  - gruppi: `GROUPS.length === 7`, id `/^gruppo-[a-z0-9]+(-[a-z0-9]+)*$/`, almeno 2 tipi, `defaultVariant` tra i tipi, niente `per100g`, etichette uniche
  - "latte": primo `gruppo-latte`, una volta sola, senza `matchedVariantId`, `pickVariant` → `latte-ps`
  - "latte scremato" → `latte-scremato`; "latte di soia" → `latte-soia`; "latte d'avena" → `latte-avena`; "petto di pollo" → `petto-pollo`; "spaghetti integrali" → `pasta-integrale`
  - `names('spaghetti')` deepEqual `['Pasta']`, senza tipo; "spag" → primo `gruppo-pasta`, senza tipo
  - primi risultati: `pollo arrosto` → `Pollo (Arrosto)`, `pasta cotta` → `Pasta (Cotta)`, `riso cotto` → `Riso (Bianco cotto)`, `skyr` → `Yogurt (Skyr)`, `ciabatta` → `Pane (Ciabatta)`
  - "riso": primo `gruppo-riso`; più sotto `gruppo-latte` con `matchedVariantId === 'latte-riso'`
  - voci vecchie: `findFood('pasta')` → nome `Pasta (Cruda)`, porzioni `[{ label: '1 porzione', grams: 80 }]`; `findFood('latte-ps').portions` = porzioni del gruppo Latte
- [ ] **Step 2:** run → FAIL (i gruppi non ci sono).
- [ ] **Step 3:** sposta le 45 voci nei 7 gruppi, ognuno al posto della prima voce della sua famiglia. Valori invariati. Le porzioni di un
  tipo si scrivono solo se diverse da quelle del gruppo. Alias dei tipi: `skyr`, `ciabatta`, `rosetta` + `michetta`, `baguette`, `wasa`,
  `pancarre` + `pan carre`, `pasta di ceci` + `pasta di lenticchie`, `tagliatelle` + `tagliolini` + `fettuccine`, `pasta lessata` +
  `pasta bollita`, `riso lessato` + `riso bollito`, `pollo al forno`. `spaghetti, penne, fusilli, rigatoni, maccheroni` diventano alias del
  gruppo Pasta. L'intestazione descrive i gruppi e che la ricerca ignora "di" e "d'".
- [ ] **Step 4:** confronto una tantum con `before.json`: per ogni id `per100g` uguale; porzioni uguali tranne il Latte (cambiate di proposito); voci non spostate identiche.
- [ ] **Step 5:** `npm test` → `# fail 0`.

### Task 4: Chip dei tipi nel picker e riga dei risultati

**Files:** Modify `index.html` (in `#food-picker`, prima di `#food-portions`), `src/styles/input.css` (dopo `.chip`), `src/ui/foodPanel.js`,
`sw.js` (`VERSION` 'v17' → 'v18'); rigenera `app.css`.

**Interfaces:**
- Consumes: `hasVariants`, `resolveFoodVariant`, `variantFood`, `pickVariant` (Task 1) e `matchedVariantId` dei risultati (Task 2).

- [ ] **Step 1:** `index.html`: `<div id="food-variants" role="radiogroup" aria-label="Tipo" class="flex gap-2 overflow-x-auto empty:hidden"></div>`.
- [ ] **Step 2:** `input.css`: `.chip:has(input:checked) { @apply bg-brand/15 ring-2 ring-brand; }` e `.chip:has(input:focus-visible)` con il contorno di `.choice`.
- [ ] **Step 3:** `foodPanel.js`: stato `variantId`; `chosenFood = () => variantFood(selected, variantId)`; `usedFoodIds()` = gli id di
  `recentFoods(logs, Infinity, currentDay, RECENT_DAYS, currentMeal)`; `renderVariants(food)` (label
  `chip cursor-pointer shrink-0 whitespace-nowrap !min-h-11 !px-4 !text-sm` con radio `sr-only`, name `food-variant`); tocco sul risultato →
  `variantId = pickVariant(...)`; `change` su `#food-variants` → porzioni del tipo + anteprima, grammi invariati; anteprima e "Aggiungi" con
  `chosenFood()`; `closePicker` e `startEdit` azzerano `variantId`; riga del gruppo: ` · ${label}` se c'è `matchedVariantId`, badge
  `${n} tipi`, kcal di `variantFood(food, pickVariant(...))`.
- [ ] **Step 4:** `npm run build:css`; `npm test` → `# fail 0`.
- [ ] **Step 5: browser** (server su :3000 o `py -I serve.py`): "latte" → riga "Latte" + "8 tipi"; tocco → Parzialmente scremato scelto;
  150 g poi Scremato → grammi 150, anteprima 53 kcal; Aggiungi → "Latte (Scremato) · 150 g"; "latte scremato" → Scremato già scelto;
  "pasta" → Cruda con "1 porzione · 80 g", poi Cotta → "1 porzione · 220 g"; frecce da tastiera tra i chip; vista a 375 px; rimuovere le voci di prova.

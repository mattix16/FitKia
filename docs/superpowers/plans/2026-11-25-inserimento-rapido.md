# Inserimento rapido: piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a ricerca vuota niente dizionario, porzione proposta al posto di 100 g, nessuna tastiera automatica, "+" per aggiungere subito.

**Architecture:** la logica nuova è pura in `src/data/foods.js` (`listFoods`, `defaultServing`); `src/ui/foodPanel.js` la usa per disegnare
righe e pannello. Diario, store e log non cambiano.

**Tech Stack:** JavaScript ES modules, `node:test`, Tailwind CLI 3 (`app.css` generato e committato), PWA.

**Spec:** `docs/superpowers/specs/2026-11-25-inserimento-rapido-design.md`

## Global Constraints

- Non toccare `storage.js`, `log.js`, `store.js`, `validation.js`; ogni aggiunta passa da `addWithUndo` (messaggio con "Annulla").
- `foods.js` resta puro. Testi in `innerHTML` con `escapeHtml`. Pulsanti di almeno 44 px.
- Node: prefisso `$env:PATH = "$env:APPDATA\fnm\node-versions\v26.13.1\installation;$env:PATH"`. Niente commit (si propongono alla fine).

## Review Focus

- Alimento tuo senza porzioni e mai usato: la riga dice "100 g · N kcal" e il "+" aggiunge 100 g. → test di `defaultServing` (Task 2).
- Gruppo con il tipo indicato dalla ricerca: il "+" aggiunge quel tipo, non il default. → verifica nel browser (Task 4).
- "+" premuto due volte di fila: due voci, ognuna con il suo "Annulla". → verifica nel browser (Task 4).
- Recenti che cambiano ordine dopo un'aggiunta: il ✓ resta sulla riga giusta. → verifica nel browser (Task 4).
- Modifica di una voce già aggiunta: grammi della voce, nessun "+" né tipi. → verifica nel browser (Task 4).

---

### Task 1: Elenco vuoto senza dizionario
**Files:** `src/data/foods.js`, `src/ui/foodPanel.js`, `src/config.js` (commento di `MAX_RESULTS`), `test/foods.test.js`.
**Produces:** `listFoods(query, customFoods = []) → Promise<food[]>`.
- [ ] Test: `listFoods('', [mine])` → `[mine]`; `listFoods('   ', [])` → `[]`; `listFoods('latte')` deepEqual `searchFoods('latte')`. Run → FAIL.
- [ ] Implementa `listFoods`; `showResults` la usa; a ricerca vuota titolo "I tuoi alimenti" (solo se ce ne sono) o riga di suggerimento.
- [ ] `node --test` → `# fail 0`.

### Task 2: Porzione proposta
**Files:** `src/data/foods.js` (funzione + ordine porzioni di Latte e nuggets), `src/ui/foodPanel.js`, `test/foods.test.js`.
**Produces:** `defaultServing(food, lastGrams?) → { grams, label | null }`.
- [ ] Test: uovo → `{ 60, '1 uovo' }`; uovo con 120 → `{ 120, null }`; uovo con 60 → `{ 60, '1 uovo' }`; petto di pollo → `{ 100, null }`;
  `lastGrams` 0 / NaN / undefined ignorati; `findFood('latte-ps')` → `{ 200, '1 tazza / bicchiere' }`; nuggets → `{ 108, '6 nuggets' }`;
  aggiorna il test delle porzioni del Latte. Run → FAIL.
- [ ] Implementa; righe con "porzione · g · kcal"; il pannello si apre con quei grammi.
- [ ] `node --test` → `# fail 0`.

### Task 3: Niente tastiera automatica
**Files:** `src/ui/foodPanel.js`, `test/markup.test.js`.
- [ ] Test statico: `foodPanel.js` non contiene `$('food-grams').focus()`. Run → FAIL.
- [ ] `showPicker` mette il focus su `#food-add`. `node --test` → `# fail 0`.

### Task 4: "+" per aggiungere subito, riga per aprire
**Files:** `index.html` (`#food-recents` in colonna), `src/styles/input.css` (`.quick-add`), `src/ui/foodPanel.js`, `sw.js` (v19), `readme.md`, `app.css`.
- [ ] Recenti come righe (nome, porzione · kcal, "+"); risultati con "+"; ✓ per ~1,2 s (`data-added`), anche dopo un ridisegno.
- [ ] `npm run build:css`; `node --test` → `# fail 0`.
- [ ] Browser: le cinque voci della Review Focus e il flusso completo; poi pulizia dei dati di prova.

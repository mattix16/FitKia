# Foglio più corto: piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "Già aggiunti" e "Salva come preferito" dietro una barra in fondo (vista Pasto); "Aggiungi un alimento tuo" solo mentre si cerca.

**Architecture:** il foglio resta uno solo con due viste (`add` / `meal`) governate da `setView` in `src/ui/foodPanel.js`; la barra è un pulsante nel piede.
Un solo pezzo di logica pura nuovo (`customFoodNameFor`, in `src/data/foods.js`). Diario, store e log non cambiano.

**Tech Stack:** JavaScript ES modules, `node:test`, Tailwind CLI 3 (`app.css` generato e committato), PWA.

**Spec:** `docs/superpowers/specs/2026-11-25-foglio-piu-corto-design.md`

## Global Constraints

- Non toccare `storage.js`, `log.js`, `store.js`, `validation.js`. Id, `data-*` e `aria-*` esistenti invariati; testi in `innerHTML` con `escapeHtml` (o `textContent`).
- `foods.js` resta puro. Pulsanti di almeno 44 px. Niente tastiera automatica quando cambia la vista.
- Node: prefisso `$env:PATH = "$env:APPDATA\fnm\node-versions\v26.13.1\installation;$env:PATH"`. `npm run build:css` per ultimo (il `watch:css` dell'utente non minifica). Niente commit (si propongono alla fine).

## Review Focus

- Tasto indietro di Android e Esc nella vista Pasto: tornano all'aggiunta, non chiudono il foglio. → test statico in Task 2 + prova nel browser.
- Rimuovere l'ultimo alimento dalla vista Pasto: si resta lì, "Annulla" lo riporta, tornando indietro la barra è nascosta se il pasto è vuoto. → browser.
- Modifica dei grammi dalla vista Pasto e poi "indietro" con la modifica aperta: la modifica si chiude, la vista Aggiungi non resta con "Aggiorna". → browser.
- Modulo alimento tuo: aperto senza risultati, chiuso con risultati, non si richiude mentre si compila, nome proposto lungo più di 40 caratteri. → browser.
- Foglio basso a ricerca vuota: non deve "saltare" in modo fastidioso scrivendo. → browser a 375 px.

---

### Task 1: Alimento tuo solo quando serve
**Files:** `src/data/foods.js`, `src/ui/foodPanel.js`, `index.html` (`#custom-food-details` nascosto di partenza), `test/foods.test.js`.
**Produces:** `customFoodNameFor(query) → string`.
- [ ] Test: `customFoodNameFor('  torta   della nonna ')` → `'Torta della nonna'`; `''` e `'   '` → `''`; `'è buono'` → `'È buono'`. Run → FAIL.
- [ ] Implementa `customFoodNameFor` (spazi ai bordi e doppi, prima lettera maiuscola). Run → PASS.
- [ ] `index.html`: il `<details>` parte `hidden`. `showResults`: visibile solo cercando; con risultati chiuso e "Non lo trovi? Crea «testo»", senza aperto e
  "Crea «testo» come alimento tuo" (`textContent`); `open` cambia solo quando cambia il caso; Nome proposto se vuoto o ancora l'ultimo proposto;
  la riga vuota dei risultati a ricerca vuota dice anche "Se non c'è, lo crei tu."
- [ ] `node --test` → `# fail 0`.

### Task 2: Vista Pasto e barra in fondo
**Files:** `index.html`, `src/ui/foodPanel.js`, `src/styles/input.css`, `src/main.js`, `test/markup.test.js`, `sw.js` (v20), `readme.md`, `app.css`.
**Produces:** `foodPanelBack() → boolean` (esportata da `foodPanel.js`).
- [ ] Test (`markup.test.js`): ordine nel foglio `food-search`, `food-meal-back`, `food-scroll`, `food-add-view`, `food-results`, `custom-food-details`,
  `food-meal-view`, `food-entries`, `favorite-form`, `food-undo`, `food-meal-bar`, `food-picker`, …; `input.css` contiene `html[data-keyboard] #food-meal-bar`;
  `main.js` chiama `foodPanelBack()`. Run → FAIL.
- [ ] `index.html`: pulsante `#food-meal-back` dopo la ricerca (nascosto); il centro in due contenitori (`#food-add-view`: tutto quello di prima tranne
  "Già aggiunti"; `#food-meal-view`, nascosto: "Già aggiunti" e il modulo dei preferiti); `#food-meal-bar` nel piede.
- [ ] `foodPanel.js`: stato `view`; `setView(next)` (mostra/nasconde, ricerca/indietro, scorrimento, focus, chiude una modifica aperta); `renderMealBar()`
  (chiamata da `renderEntries`, `showPicker`, `closePicker`); clic sulla barra e su indietro; `cancel` del dialog; `foodPanelBack()`; `openFoodPanel` parte dalla vista Aggiungi.
- [ ] `input.css`: regola della tastiera. `main.js`: `if (foodPanelBack()) return true;` in `onHardwareBack`.
- [ ] `sw.js` v20; riga nel `readme.md`; `npm run build:css`; `node --test` → `# fail 0`.
- [ ] Browser: la Review Focus e il flusso completo (barra, vista Pasto, modifica, rimozione, preferito, indietro, Esc, 375 px); poi pulizia dei dati di prova.

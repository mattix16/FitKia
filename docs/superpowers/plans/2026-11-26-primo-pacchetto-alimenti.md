# Primo pacchetto di alimenti: piano di implementazione

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** circa 90 cibi nostrani e circa 70 prodotti di marca comuni nel dizionario curato.

**Architecture:** solo dati: nuove voci in fondo a `src/data/foods.js` (due sezioni), id nuovi nella guardia `test/fixtures/food-ids.json`, test di copertura in
`test/foods.test.js`. Nessuna modifica a ricerca, interfaccia, store o log.

**Tech Stack:** JavaScript ES modules, `node:test`, PWA.

**Spec:** `docs/superpowers/specs/2026-11-26-primo-pacchetto-alimenti-design.md`

## Global Constraints

- Voce: `{ id, name, per100g: { kcal, protein, carbs, fat }, portions?, aliases? }`; id kebab-case nuovo e mai riusato; nome ≤ 40 caratteri, unico (anche senza accenti);
  valori con al massimo un decimale, macro ≤ 100 g, kcal ≤ 900 e coerenti con 4P+4C+9G; la PRIMA porzione è quella proposta (la più comune).
- Marche: valori letti da Open Food Facts (sola lettura), mai a memoria; citazione ODbL nell'intestazione di `foods.js` e nel README.
- Non toccare `storage.js`, `log.js`, `store.js`, `validation.js`, interfaccia. Node: prefisso `$env:PATH = "$env:APPDATA\fnm\node-versions\v26.13.1\installation;$env:PATH"`.
- File con fine riga CRLF nella copia di lavoro: modificare con Edit (rispetta il fine riga). Niente commit (si propongono alla fine).

## Review Focus

- Una voce nuova che "ruba" il primo posto a una generica già giusta (es. "mars" prima di "marmellata", "orzo" prima dell'orzo perlato). → i test di primo risultato esistenti.
- Un valore di Open Food Facts per porzione scambiato per 100 g, o in kJ al posto di kcal. → controllo di plausibilità + confronto con quello che so del prodotto.
- Nomi con apostrofi o simboli ("M&M's", "Nutella B-ready"): la ricerca e l'interfaccia li gestiscono. → test di ricerca.
- Doppioni con voci già presenti con un altro nome ("Fritto misto" vs "Calamari fritti"). → nomi unici + controllo manuale.
- Porzioni strane (1 confezione = 50 g, ma 2 barrette): la prima è quella tipica. → controllo manuale.

---

### Task 1: Cibi nostrani
**Files:** `src/data/foods.js` (sezione "Cucina italiana (aggiunte)"), `test/fixtures/food-ids.json`, `test/foods.test.js`.
- [ ] Test: nuova copertura (almeno 80 cibi nostrani prima senza risultato ora ne hanno uno) e primi risultati (`ossobuco`, `pizzoccheri`, `ricciarelli`, `caciocavallo`,
  `vitello tonnato`); il test della dimensione sale a 500. Run → FAIL.
- [ ] Aggiungi le voci, gli id alla guardia. `node --test` → `# fail 0`.

### Task 2: Prodotti di marca
**Files:** stessi di Task 1, più intestazione di `foods.js` e `readme.md`.
- [ ] Test: copertura delle marche e primi risultati (`twix`, `kinder bueno`, `pan di stelle`, `pringles`, `coca cola`). Run → FAIL.
- [ ] Valori da Open Food Facts (script in scratchpad), voci, id alla guardia, citazione. `node --test` → `# fail 0`.

### Task 3: Verifica e finiture
**Files:** `sw.js` (v21), `readme.md`.
- [ ] Browser: cercare "twix", "ossobuco", "pizzoccheri": riga, porzione proposta, "+". Cambiare `VERSION`. `node --test` → `# fail 0`.

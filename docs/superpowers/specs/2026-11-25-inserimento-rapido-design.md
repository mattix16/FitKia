# Inserimento rapido: elenco vuoto pulito, porzione proposta, niente tastiera, "+" per aggiungere (design doc, 2026-11-25)

Approvato dall'utente il 2026-11-25 ("Sì, fai 1–4") dopo il benchmark con Cronometer e la diagnosi del pannello alimenti.

## Perché

Nei test gli utenti trovano l'inserimento macchinoso e Cronometer più veloce. Cronometer non usa meno tap: è più prevedibile (una cosa per
schermata, valori proposti già giusti). Il pannello di Fitkia oggi mostra tutto insieme (386 righe di dizionario a ricerca vuota), propone
sempre 100 g, apre la tastiera appena scegli un alimento e dà due significati opposti allo stesso tocco (chip dei Recenti = aggiunge,
riga dei risultati = apre).

## Obiettivi, non obiettivi

- Obiettivi: (1) a ricerca vuota niente dizionario; (2) porzione proposta al posto di 100 g, anche nelle righe; (3) nessuna tastiera
  automatica; (4) un gesto, un significato: la riga apre il dettaglio, il "+" aggiunge subito, nei Recenti e nei risultati.
- Non obiettivi (punto 5 e oltre): spostare "Già aggiunti" e "Salva preferito" in una barra, cambio pasto nel titolo, stepper della
  quantità, Multi-Add, scanner.
- Anti-obiettivi: aggiunte "silenziose" senza conferma (ogni aggiunta mostra il messaggio con "Annulla"); toccare storage, log o la forma
  delle voci del diario.

## Progetto

1. **Elenco vuoto** — `listFoods(query, customFoods)` in `foods.js`: con testo = `searchFoods`; a ricerca vuota solo gli alimenti tuoi
   (non c'è un altro posto dove sfogliarli), con il titolo "I tuoi alimenti". Senza alimenti tuoi: una riga di suggerimento ("Cerca tra
   oltre 400 alimenti…"). `searchFoods('')` resta com'è (lo usa il controllo dei nomi doppi).
2. **Porzione proposta** — `defaultServing(food, lastGrams)` in `foods.js` (su un alimento già appiattito): i grammi dell'ultima volta,
   altrimenti la prima porzione, altrimenti 100 g; `label` = la porzione con quei grammi, se c'è. Le righe mostrano
   "1 tazza / bicchiere · 200 g · 92 kcal" (o "150 g · 69 kcal"); il pannello si apre con quei grammi. I grammi dell'ultima volta vengono da
   `recentFoods` (prima quelli del pasto aperto). Scelta mia: la prima porzione è quella proposta, quindi il Latte passa a
   [1 tazza / bicchiere, Goccio nel caffè] e i nuggets a [6 nuggets, 1 nugget].
3. **Niente tastiera** — scegliere un alimento non mette più il focus sul campo grammi: va su "Aggiungi" (Invio aggiunge, sul telefono non
   si apre la tastiera). Un test statico lo controlla.
4. **"+" = aggiungi subito** — ogni riga (Recenti e risultati) ha a destra un pulsante "+" (`.quick-add`, 44 px) che registra la porzione
   mostrata (per un gruppo il tipo proposto), con il messaggio "Annulla" e il "+" che diventa ✓ per ~1 secondo. Toccare la riga apre il
   pannello con gli stessi valori. I Recenti diventano righe (nome, porzione · kcal, "+") invece di chip. Righe degli alimenti tuoi:
   [riga][+][✕].

## Test

- `foods.test.js`: `listFoods` (vuota, solo spazi, con testo); `defaultServing` (ultima volta, prima porzione, 100 g, etichetta solo se i
  grammi coincidono, valori non validi ignorati); prima porzione di Latte e nuggets.
- `markup.test.js`: nessun `focus()` sul campo grammi in `foodPanel.js`.
- Browser: elenco vuoto, righe con porzione, "+" con ✓ e "Annulla", riga che apre il pannello, nessuna tastiera.

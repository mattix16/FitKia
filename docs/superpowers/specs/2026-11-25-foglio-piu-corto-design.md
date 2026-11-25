# Foglio più corto: vista "Pasto" dietro la barra e alimento tuo solo quando serve (design doc, 2026-11-25)

Approvato dall'utente il 2026-11-25 ("Adesso svolgiamo l'ultimo punto il 5"): è il punto 5 del piano d'azione dopo il benchmark con Cronometer.

## Perché

Dopo i punti 1–4 il foglio "Aggiungi alimento" propone già la porzione giusta e aggiunge con un "+", ma sotto ricerca e risultati restano due blocchi
che servono a pochi e allungano tutti: "Già aggiunti" con "Salva come preferito" (la lista del pasto più il modulo dei preferiti) e "Aggiungi un
alimento tuo" (un modulo di cinque campi, sempre lì). Chi vuole solo aggiungere scorre oltre cose che non gli servono.

## Obiettivi, non obiettivi, anti-obiettivi

- Obiettivi: (1) "Già aggiunti" e "Salva come preferito" dietro una barra in fondo ("Pranzo · 2 alimenti · 447 kcal ›"); (2) "Aggiungi un
  alimento tuo" solo mentre si cerca, aperto quando la ricerca non trova nulla.
- Non obiettivi: cambio pasto nel titolo, stepper della quantità, Multi-Add, scanner; modifiche a `storage.js`, `log.js`, `store.js`, `validation.js`.
- Anti-obiettivi: perdere qualcosa di raggiungibile (modifica dei grammi, rimozione, "Annulla", salvataggio del preferito); un secondo foglio sopra il
  primo (tasto indietro, focus e animazioni su due livelli); una barra che con la tastiera aperta copre i campi.

## Approcci considerati

- **Vista "Pasto" nello stesso foglio** [scelto]: la barra cambia il centro (e l'intestazione) da "Aggiungi" a "Pasto"; un foglio, un livello; "‹ Aggiungi
  altri alimenti" per tornare; il tasto indietro di Android e Esc tornano all'aggiunta prima di chiudere. Modifica, rimozione e preferiti restano gli
  stessi, cambia solo dove stanno.
- Secondo foglio (`<dialog>`) sopra il primo: due livelli sovrapposti, tasto indietro e animazioni da gestire due volte. Scartato.
- Cassetto a mezza altezza nello stesso foglio: ricerca e lista visibili insieme, ma con la tastiera aperta (~250 px utili) non c'è spazio. Scartato.

## Progetto

**Barra** (`#food-meal-bar`, nel piede tra `#food-undo` e `#food-picker`): "Pranzo · 2 alimenti" a sinistra, "447 kcal" in grassetto e una freccia a
destra; è un pulsante da almeno 44 px con `aria-label`. Visibile solo nella vista Aggiungi, con almeno un alimento nel pasto e a picker chiuso (il picker
occupa già il piede). Con la tastiera aperta si ritira (`html[data-keyboard] #food-meal-bar`, come la barra in basso dell'app). Il totale è
`mealTotals` di `log.js`, il conteggio `formatFoodCount`.

**Vista Pasto**: centro = "Già aggiunti" (la lista com'è, con modifica e rimozione) + "Salva questo pasto come preferito" (solo con almeno un alimento);
intestazione = titolo e chiudi come sempre, al posto della ricerca il pulsante "‹ Aggiungi altri alimenti". La modifica dei grammi apre il picker nel piede
come prima. Tornare alla vista Aggiungi chiude una modifica aperta. Il centro riparte dall'alto entrando e riprende lo scorrimento di prima tornando. Il
focus segue la vista (entrando va sul pulsante "indietro", tornando sulla barra, o sul pulsante di chiusura se il pasto è vuoto: niente tastiera
automatica). Se si rimuove l'ultimo alimento si resta nella vista, con "Nessun alimento aggiunto" e "Annulla" che lo riporta.

**Tasto indietro**: `foodPanelBack()` (esportata da `ui/foodPanel.js`) torna alla vista Aggiungi e restituisce true se era nella vista Pasto; `main.js` la
prova prima di `backAction`. Esc nel browser: l'evento `cancel` del `<dialog>` fa lo stesso.

**Alimento tuo**: il `<details id="custom-food-details">` è nascosto a ricerca vuota. Cercando: con risultati è chiuso e dice "Non lo trovi? Crea «testo»";
senza risultati è aperto e dice "Crea «testo» come alimento tuo". Lo stato aperto/chiuso cambia solo quando cambia il caso (così non si richiude mentre
si compila). Il campo Nome parte con `customFoodNameFor(testo)` ("torta della nonna" → "Torta della nonna") se è vuoto o ancora quello proposto
prima. La riga vuota dei risultati aggiunge "Se non c'è, lo crei tu." perché il modulo non è più visibile a ricerca vuota.

## Scelte mie (da controllare)

- Il modulo compare anche con risultati, ma chiuso e in una riga sola ("Non lo trovi? Crea «testo»"): la tabella del piano diceva "solo quando la
  ricerca non trova nulla", lo schizzo mostrava la riga sotto i risultati. Senza questa riga chi cerca "pasta" e non trova la sua non avrebbe come creare
  il suo alimento. Costo se sbagliata: una riga in più sotto i risultati.
- La barra sparisce con il picker aperto e con la tastiera aperta: lo spazio utile dei telefoni è poco.
- Il foglio, con il centro più corto, a ricerca vuota è basso: se salta troppo mentre si scrive, si fissa un'altezza minima del centro.

## Test

- `foods.test.js`: `customFoodNameFor` (spazi, maiuscola, vuoto, accentate).
- `markup.test.js`: id e ordine nel foglio (indietro, vista Aggiungi, vista Pasto, barra nel piede), regola CSS della tastiera, `foodPanelBack` in `main.js`.
- Browser: barra e conteggi, vista Pasto (modifica, rimozione con "Annulla", preferito), tornare indietro (pulsante, Esc), modulo alimento tuo nei tre casi
  (vuota, con risultati, senza), foglio a 375 px.

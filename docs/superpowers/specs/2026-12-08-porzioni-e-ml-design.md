# Porzioni chiare e bevande in ml (2026-12-08)

## Problema
Dal test di Mattia: le porzioni sono ambigue (si scrivono solo grammi, «2 fette» va calcolato a mano) e gli alimenti tuoi da bere, come uno shaker di proteine, non si possono indicare in ml.

## Scelte
- **Unità come etichetta, non come conversione.** La quantità resta nel campo `grams` di voci, porzioni e ingredienti; `unit: 'ml'` accanto dice di leggerla in millilitri e che i valori dell'alimento sono per 100 ml. Il calcolo (valori per 100 × quantità / 100) è lo stesso. Assente = grammi: i dati e i backup di prima valgono così come sono, nessuna migrazione. Logica in `src/units.js`.
- **Dove vive `unit`:** alimenti tuoi (non le ricette, sempre in grammi), voci del diario, pasti salvati, ingredienti delle ricette (snapshot), bevande del dizionario curato (anche il gruppo Latte), prodotti di marca con una porzione da bere («1 bicchiere», «1 bottiglia», «1 calice»).
- **Backup:** `unit` facoltativa; `'g'` o `'ml'` accettate, ogni altro valore fa rifiutare il file come gli altri campi rovinati.
- **Esportazione:** CSV con «Quantità» e «Unità» al posto di «Grammi»; PDF «300 ml».
- **Contatore porzioni:** sotto i chip delle porzioni, «N × porzione (quantità)» con − e +; passi di uno, con ½ come minimo. Conta sull'ultimo chip toccato, o su quello di cui la quantità è un multiplo, o sul primo. Una quantità scritta a mano non tonda: «circa 1,3 ×».

## Non fatto qui
- Densità reale (1 ml di olio ≠ 1 g): le bevande sono quasi acqua, l'approssimazione 1 ml ≈ 1 g del dizionario resta.
- Alimenti comuni senza marca in più: è un lavoro a parte.

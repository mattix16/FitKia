# Codice non trovato e scansione in serie (2026-12-08)

Dalla roadmap v1.1 («Fitkia e le app di punta»), voci 5 e 6. Nessun nuovo permesso, nessuna rete, nessun dato nuovo salvato.

## Codice non trovato
- Solo per un codice **letto con la fotocamera**, con cifra di controllo giusta e assente dal dizionario (`barcodeOutcome` = `missing`): si apre subito la vista «Alimento tuo» con il codice nel campo e una riga che lo dice (`notFoundNote`), che invita a copiare i valori e a fotografare l'etichetta.
- Una volta sola per lettura: tornando indietro restano l'elenco, la riga del motivo e «Crea un alimento tuo con questo codice».
- Un codice scritto a mano non apre il modulo: può essere un errore di battitura.

## Scansione in serie
- Stato puro in `src/scanSeries.js` (`createScanSeries`). Conta solo un'aggiunta del **prodotto letto** (stesso codice, anche UPC-A/EAN-13: `isScannedFood`), dal «+» o da «Aggiungi», al pasto o alla ricetta.
- Dopo il primo: compare «Scansiona il prossimo prodotto» (scelta esplicita: chi legge un solo prodotto non si ritrova la fotocamera riaperta).
- Serie partita: a ogni prodotto letto e aggiunto la fotocamera si riapre da sola (350 ms, per vedere la spunta). Nella finestra della fotocamera: «Inquadra il prossimo prodotto», «In serie: N prodotti aggiunti», l'ultimo aggiunto con «Annulla» (la pagina sotto non si vede) e «Fine».
- «Fine», indietro o permesso negato chiudono la serie; sotto la ricerca «Serie finita: N prodotti aggiunti.». Riaprire il foglio azzera tutto.
- Un prodotto non trovato durante la serie passa dal modulo: salvato e aggiunto, la serie continua.

## Prove
- `test/scanSeries.test.js` (logica pura).
- `npm run e2e`: un ponte Capacitor finto (BarcodeScanner) legge un prodotto noto, uno sconosciuto (modulo, salvataggio, riapertura), «Annulla» nella fotocamera, «Fine», e un codice scritto a mano.
- Da provare sul telefono: la riapertura della fotocamera dopo l'aggiunta.

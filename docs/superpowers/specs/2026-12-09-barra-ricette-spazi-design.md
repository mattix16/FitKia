# Barra in basso, pagina Ricette e spazi delle pagine (9 dicembre 2026)

Richiesta di Mattia: la barra in basso «non è più in linea con lo stile dell'app», serve una pagina dedicata alle ricette e alla gestione del cibo in modo
dettagliato, e le pagine diverse dalla Home sono troppo accorpate.

## Barra in basso

- Prima: capsula di vetro («Liquid Glass») con tre voci e una lente che scivola, più una bolla di vetro separata per Aggiungi. Il resto dell'app invece è fatto
  di schede bianche con bordo sottile e quadratini colorati: la barra era l'unico elemento di vetro.
- Ora: una sola scheda (`.tab-bar`: superficie quasi piena con un velo sfocato, bordo sottile, angoli di 28 px, ombra morbida) con cinque posti:
  **Home · Diario · [+] · Ricette · Progressi**. La voce attiva (`aria-current`, ui/nav.js) colora la «pillola» dietro l'icona con il brand al 20%,
  come i quadratini `.tone-icon`, riempie l'icona e scurisce il testo. Il `+` è al centro, pieno nel colore delle azioni (`--action`).
- Impostazioni restano fuori dalla barra (icona in alto nella Home), come in PR 13.
- Nessuna emoji: icone SVG a tratto 1.8 come le altre. L'icona Ricette è la pentola già usata per le ricette.

## Pagina Ricette (`#recipes`)

- Esce dal Diario (che torna a mostrare solo i giorni, senza schede in alto).
- Logica pura in `src/library.js` (`libraryItems`, `libraryCounts`, `filterLibrary`), disegno in `src/ui/recipesPage.js`.
- Due riquadri in alto: «Nuova ricetta» e «Nuovo alimento» (aprono gli editor del foglio alimenti già esistenti, sul pasto dell'ora di oggi).
- Ricerca senza accenti su nome, ingredienti delle ricette e alimenti dei pasti salvati; filtri Tutto / Ricette / Pasti / Alimenti con le cifre.
- Con «Tutto» le voci sono in tre gruppi (Ricette, Pasti salvati, Alimenti tuoi), ognuno in ordine alfabetico.
- Ogni scheda: icona tinta, nome (fino a due righe), cosa contiene, «Aggiungi»; kcal grandi con la base («per 1 porzione (250 g)», «per il pasto intero»,
  «per 100 g/ml»), barra della ripartizione delle kcal tra proteine, carboidrati e grassi, i tre macro; sotto fibre, grassi saturi, sale e zuccheri.
  Un valore che non si conosce è «—» (mai zero); se non se ne conosce nessuno, una riga sola «non indicati». Per un pasto salvato un valore esteso si somma
  solo se lo conoscono tutti i suoi alimenti (come per le ricette).
- Toccare il nome apre la modifica (ricetta, alimento tuo o pasto salvato).

## Spazi

- Classi comuni `.page`, `.page-header`, `.page-title`, `.page-lede`, `.section-label` per Diario, Ricette, Progressi, Impostazioni.
- 28 px tra intestazione e contenuto, 24 px tra le schede (prima 16), 20 px tra i campi dei moduli delle Impostazioni (prima 12),
  righe delle statistiche separate da una linea sottile.

## Da verificare

- Tasto Indietro di Android dalla pagina Ricette (deve tornare alla Home: `backAction` lo prevede, provato solo nei test).
- Prova su telefono vero: altezza della barra con la barra dei gesti, area di tocco del `+`.

# Piatti dall'elenco PAT

Mattia ha dato un elenco di 823 Prodotti Agroalimentari Tradizionali (PAT) regione per regione e ha chiesto di scegliere quali inserire come alimenti
comuni senza marchio. Base: il ramo della PR 18 (piatti comuni), stesse regole di fonte e di porzione.

## Il file

Il CSV era rovinato nella codifica: ogni lettera accentata in UTF-8 (2 byte, `C3 xx`) aveva il primo byte cambiato in `E0` («Baccal� », «Tiramis�¹»).
Rimesso `C3` al posto di `E0` davanti a ogni byte di continuazione, il file si legge in UTF-8: tutti gli 823 nomi recuperati, nessuno perso.

## Criterio

- **Inserito**: un piatto o un prodotto che una persona può davvero trovarsi a registrare (in trattoria, da parenti, in pasticceria) e che non c'era.
- **Nome alternativo**: lo stesso prodotto di una voce che c'è già, con una zona o un marchio di tutela (Prosciutto di Parma → Prosciutto crudo,
  Cappelletti → Tortellini in brodo, Brodetto → Cacciucco). Il nome si aggiunge agli `aliases` della voce (`PAT_ALIASES`, applicato da `addAliases`).
- **Già presente**: c'era già con quel nome (Carbonara, Pizza Margherita, Parmigiano…).
- **Scartato**, con il motivo: troppo locale; formaggio o salume di piccola produzione senza scheda CREA; varietà di frutta e verdura (stessi valori
  del generico); pane comune; formato di pasta (si registra il condimento); frattaglie o carni che il dizionario non ha; ingredienti da pochi grammi.

L'esito di ogni riga è in `2026-12-09-piatti-pat-elenco.tsv`, e `test/dishesPat.test.js` controlla che ogni voce indicata esista.

## Fonti

- `PAT_INGREDIENTS`: schede CREA lette il 9/12/2026 (codice in `source`): Pecorino 166050 (come «Pecorino stagionato»: sardo, toscano, canestrato),
  Pecorino siciliano 166070, Soppressata di Calabria 110740, Ciccioli 110130, Cardi cotti 005195, Fiori di zucca 005330, Fave secche 004410,
  Grano saraceno 000050. Il CREA non ha Castelmagno, Bra, Raschera, Toma, Bitto, Casera, Quartirolo, Montasio, Piave, Monte Veronese, Casatella,
  Squacquerone, formaggio di fossa, Ragusano, Finocchiona, coppa di testa, cinghiale, coda di bue, peperoni cruschi: quelle voci non entrano.
- `PAT_DISHES`: ricette per una persona calcolate da `dishFromRecipe`, stesse stime di cottura di `dishesItaly.js`; le sostituzioni sono scritte
  nell'intestazione di `dishesPat.js`.

# Zuccheri, grassi saturi, sale e fibre nel dizionario grande (9/12/2026)

Richiesta di Mattia: i valori dettagliati (zuccheri, grassi saturi) in almeno il 30-50% del dataset.

## Situazione

L'app (schema 3) e il formato `#fitkia-foods v2` sapevano già portare fibre, saturi, sale e zuccheri, ma `foods-it.tsv` era ancora `v1`: generato il 23/11 prima del formato v2,
e rigenerarlo da capo perderebbe le 18.875 righe tolte a mano il 27/11. Da cloud `static.openfoodfacts.org` è bloccato; il bucket ufficiale su AWS (`openfoodfacts-ds`) no.

## Scelte

- **Arricchire, non rigenerare** (`createDictionaryEnricher`, `build:dictionary -- foods-it.tsv --enrich <esportazione>`): si legge l'esportazione in streaming e, per codice a barre,
  si aggiungono i quattro valori alle righe che ci sono. Righe, ordine, nomi, kcal, macro e flag restano identici.
- **Solo valori che tornano**: `extractExtended` (già usata dalla pipeline completa) scarta zuccheri > carboidrati, saturi > grassi, fibre oltre la massa che resta;
  se le kcal dell'esportazione si scostano dalla riga più di 10 kcal e del 10% il prodotto è cambiato e la riga resta senza valori nuovi (20 righe).
- **Zeri segnaposto** (`dropPlaceholderZeros`, anche nella pipeline completa): 0 g di zuccheri con più di 20 g di carboidrati (salvo nomi «senza zuccheri») e 0 g di saturi con più di 5 g di grassi
  diventano sconosciuti. Nel campione c'erano miele, torte e croissant a zero; riso e farine perdono un dato vero di 0,2-1 g, nessuno ne riceve uno falso.
- **Copertura misurata**: `foods-it.meta.json` ha `extended` (data dell'esportazione, righe trovate, cambiate, aggiunte, copertura). `test/foods-it-data.test.js` la ricalcola dal file,
  pretende soglie minime (zuccheri e saturi 90%, sale 75%, fibre 40%) e controlla Nutella e Coca-Cola.

## Risultato (esportazione 8/12/2026)

75.281 righe trovate su 75.282. Zuccheri 73.951 (98,2%), grassi saturi 74.339 (98,7%), sale 65.975 (87,6%), fibre 36.670 (48,7%). Il file passa da 4,8 a 5,7 MB.

## Fuori da qui

- Gli alimenti comuni curati (`src/data/foods.js`, 563 voci) non hanno ancora i quattro valori: vanno presi dalle tabelle CREA una voce alla volta.

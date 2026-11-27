# Dati di Open Food Facts

I file `foods-it.tsv` e `foods-it.meta.json` di questa cartella sono un estratto di **Open Food Facts** (https://world.openfoodfacts.org),
la banca dati collaborativa dei prodotti alimentari, scritta da volontari di tutto il mondo.

## Licenza

- **Banca dati**: Open Database License (ODbL) 1.0, https://opendatacommons.org/licenses/odbl/1-0/
- **Singoli contenuti** (nomi, valori nutrizionali): Database Contents License (DbCL) 1.0, https://opendatacommons.org/licenses/dbcl/1-0/
- **Titolari**: © Open Food Facts contributors.

Chi riusa questo estratto (da solo o dentro un'altra app) deve citare Open Food Facts, indicare le modifiche descritte qui sotto e offrire l'estratto,
e ciò che ne deriva, con la stessa licenza (ODbL 1.0). L'originale completo, aggiornato ogni notte, è su https://world.openfoodfacts.org/data.

## Cosa abbiamo fatto ai dati

Il file è generato da `scripts/build-dictionary.mjs` (le regole stanno in `scripts/lib/dictionary.mjs`) a partire dall'esportazione
`en.openfoodfacts.org.products.csv.gz`, nella data scritta in `foods-it.meta.json`:

1. si tengono solo i prodotti con l'Italia tra i paesi di vendita;
2. si tengono solo quelli con codice a barre valido, nome presente e valori nutrizionali per 100 g completi e coerenti tra loro (kcal con proteine, carboidrati, grassi,
   fibre, polioli e alcol; kJ con kcal), senza errori di qualità segnalati e con almeno una scansione o una scheda completa al 45%;
3. nomi e marche sono ripuliti (spazi, peso della confezione, maiuscole, emoji, alfabeti non latini); per ogni nome e marca resta un solo prodotto se i valori energetici sono praticamente uguali (è lo stesso prodotto con più codici
   a barre); si tolgono i nomi in francese o tedesco e si azzerano le «marche» che in realtà sono un tipo di prodotto («Yogurt», «Bio»...); dei caffè, degli espressi, dei tè e dei cappuccini si tengono solo i preparati (la polvere, solubile, macinata o in cialde, si toglie) e si aggiunge al nome «(preparato)», perché i valori per 100 g sono quelli di una forma o dell'altra; si tolgono anche le righe chiamate solo «Caffè», «Espresso», «Tè» o «Cappuccino» con valori impossibili per una bevanda;
4. l'ordine è la rilevanza in Italia (scansioni fatte in Italia, prefisso italiano del codice a barre, completezza della scheda) e il numero è limitato a 100.000; una pulizia a mano ha poi tolto altre righe (anomalie, nomi in francese o tedesco, prodotti simili o doppi, acque), senza cambiare l'ordine;
5. di ogni prodotto si conservano solo codice, nome, marca, kcal, proteine, carboidrati, grassi, porzione e un flag (alcol o fibre); nessuna immagine.

Le informazioni sono scritte da volontari e possono contenere errori: i valori per 100 g non sostituiscono quelli stampati sulla confezione.

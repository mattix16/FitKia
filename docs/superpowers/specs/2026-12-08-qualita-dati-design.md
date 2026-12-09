# Misurare e pulire la qualità dei dati della ricerca (8/12/2026)

Dalla roadmap «Fitkia e le app di punta» e dal report del beta test (R2, R5, R6). Il punto R7 (acqua) è stato scartato da Mattia.

## Obiettivi

1. **Misurare la ricerca**: un test automatico con le ricerche che un italiano fa più spesso; l'alimento atteso deve stare nei primi 3 risultati per almeno 9 ricerche su 10.
2. **Porzioni scritte in un modo solo**: «Porzione tipica» diventa «1 porzione», come la porzione della confezione e quella degli alimenti curati.
3. **Pulire il dizionario grande** nello script `build-dictionary`: quasi-doppioni tra marche e valori sospetti, con un rapporto di ciò che si scarta.

## Scelte

- **Il test della ricerca** (`test/search-quality.test.js`) rifà la pipeline del pannello alimenti senza DOM: `parseQuery`, `matchFoods` sul dizionario curato (con `suggestQuery` se non trova nulla), poi `createFoodIndex(...).search` con i nomi curati esclusi e la prima pagina da 12. Le attese sono righe intere come le legge chi cerca («Pane · Integrale», «Nutella · Ferrero»). 68 ricerche: alimenti base, marche, quantità («100g pasta», «2 uova»), refusi («spagheti»). Se una esce dai primi 3, il messaggio lo dice con ciò che è uscito.
- **Valori sospetti** (`suspiciousRows`): il controllo kcal/macro esistente non vede i valori sbagliati ma coerenti. Si confronta ogni riga con quelle dallo stesso nome (`groupKey`: senza accenti, maiuscole e spazi):
  - *alcohol*: kcal spiegate solo dall'alcol oltre 350 per 100 g (un superalcolico a 50° ne ha circa 280);
  - *outlier*: almeno 8 righe con quel nome, l'80% entro il 15% dalla mediana, e la riga sotto il 40% o sopra il 160% della mediana con almeno 50 kcal di differenza. Le soglie vengono dal file vero: fra 40-50% e 150-160% stavano soprattutto prodotti veri («Filetto di salmone» sott'olio, un pesto fresco);
  - *product*: il nome è un prodotto di marca (la chiave di una marca del gruppo è l'inizio del nome a parole intere; al più 6 marche), la prima riga è confermata da un'altra entro il 10%, e la riga se ne scosta oltre il 40% (e 20 kcal).
  Le righe sospette si tolgono: un valore sbagliato nel diario è peggio di «codice non trovato → alimento tuo». Si ripete finché non se ne trova più, così ripassare non cambia nulla.
- **Quasi-doppioni tra marche** (`hideNearDuplicates`): nei gruppi «prodotto di marca», le righe entro il 10% (più 5 kcal) dalla prima prendono il flag `d`. Non si tolgono, perché il codice a barre di quel barattolo deve trovarsi ancora: `foodIndex.js` le esclude dalla ricerca per nome e dalle marche, `byCode` le trova. Il flag si ricalcola da capo a ogni ripasso. Il formato resta `v1`; le versioni vecchie dell'app leggono il flag e lo ignorano.
- **Rapporto**: `foods-it.meta.json` ha `tidy.suspicious` (cumulativo) e `tidy.hidden` (righe nascoste nel file). A video un riepilogo per motivo con 5 esempi; con `--report file.tsv` l'elenco completo (tolti con il motivo, nascosti con la riga che resta).
- **Applicato al file consegnato** con il ripasso (`npm run build:dictionary -- src/data/foods-it.tsv`): 51 righe tolte, 93 nascoste. La rigenerazione completa dall'esportazione resta da fare sul PC di Mattia e perderebbe la pulizia a mano del 27/11 (vedi readme).

## Fuori da qui

- Il nome uguale alla marca («Barilla» da 359 kcal) resta: la ricerca lo manda già in fondo, e «Nutella · Nutella» è un nome vero.
- I doppioni con lo stesso nome e la stessa marca la pulizia li toglie ancora (si perde il codice a barre del secondo): passarli al flag `d` farebbe crescere il file alla prossima rigenerazione completa. Da decidere.

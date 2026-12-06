# Pulizia dei prodotti di marca: marche unificate, nomi senza confezione, forme di legumi e cereali (design doc, 2026-12-06)

Richiesta di Mattia il 2026-12-06 («la gestione del dataset non è ancora funzionale come vorrei»). Audit e proposta nel thread «Migliorare gestione dataset alimenti»;
la parte sugli alimenti tuoi (modifica, porzione propria, «copia e correggi») la fa il thread «Aggiungere pasti salvati e prodotti personalizzati».

## Perché (misurato su `src/data/foods-it.tsv`, 75.431 prodotti)

- **Marche scritte in più modi**: 672 marche compaiono con grafie diverse («Rio Mare», «Rio mare», «RIO mare»; «Tesori dell'Arca» in 10 modi; «FiorFiore Coop» e «Fior Fiore Coop»),
  più forme societarie o di filiale che la pulizia non toglie («Barilla G. e R. Fratelli», «Ferrero Technical», «Coca-cola Services Sa/nv», «Milbona (Lidl)»).
  Nella riga del prodotto la marca appare in modi diversi, e i doppioni «stesso nome, stessa marca» non si riconoscono.
- **Peso e confezione dentro il nome** (circa 90): «Riso Basmati g 500, Scatola», «Philadelphia original spalmabile 62 g. x 2», «Pasta Bucatini N 5 KG 1, Sacchetto»,
  «Tenerezze Limone MB 200g x 10». La pulizia di prima toglieva il peso solo in coda.
- **Nomi in spagnolo, danese, norvegese** e altre parole tedesche che la lista di prima non conosceva: «Queso rallado Grana Padano», «Tomates Pelées», «Prosciutto Crudo geschnitten»,
  «Gelato Sandwich Vegansk, 8stk», «Philadelphia so leicht».
- **Legumi e cereali con lo stesso nome e valori tre volte diversi**: «Ceci · Esselunga» 339 kcal (secchi) e «Ceci · Despar» 126 (lessati); «Lenticchie» 352 e 94; «Riso · Isola Bio» 67 (cotto)
  contro 349. Chi sceglie la riga sbagliata registra tre volte le calorie vere (o un terzo). È lo stesso problema del caffè «preparato» e «in polvere», già risolto con un'etichetta.

## Obiettivi, non obiettivi, anti-obiettivi

- Obiettivi: (1) ogni marca scritta in un solo modo; (2) niente peso o confezione nel nome; (3) meno nomi in altre lingue; (4) legumi e cereali dicono se sono secchi/crudi o lessati/cotti;
  (5) regole pure e provate in `scripts/lib/dictionary.mjs`, valide sia per il ripasso del file già generato sia per una rigenerazione dall'esportazione.
- Non obiettivi: fibre, zuccheri e sale (servono l'esportazione da 1,5 GB, scaricabile solo dal computer di Mattia: dal cloud l'host è bloccato); l'app (`src/ui/*`, `foods.js`); i nomi in inglese
  (sono prodotti italiani venduti con un nome inglese, si cercano anche così).
- Anti-obiettivi: togliere prodotti veri; cambiare gli id (`off-<codice>`) o l'ordine di rilevanza; rendere il file non idempotente (un secondo ripasso non deve cambiare nulla).

## Progetto (tutto in `scripts/lib/dictionary.mjs`, applicato da `tidyRows`)

### Marche (`unifyBrands(rows)`, nuova, prima del resto di `tidyRows`)

- Chiave di una marca: `fold` senza spazi (accenti, maiuscole, apostrofi e simboli non contano: «Pam & Panorama» = «Pam Panorama» = «PAM Panorama»).
- Un parentesi in coda si toglie («Milbona (Lidl)» → «Milbona», «Certossa (LIDL)» → «Certossa»).
- Alias espliciti, una lista corta di filiali e ragioni sociali di marche grandi: «Barilla G. e R. Fratelli» e «Barilla Norge» → Barilla, «Ferrero Technical» → Ferrero,
  «Coca-cola Services Sa/nv» → Coca-Cola, «Nestlé Norge As» → Nestlé, «Mondelez International» e «Mondelez Italia» → Mondelez, «Lidl Italia» → Lidl, «Mulino Bianco Barilla» → Mulino Bianco.
- Per ogni chiave vince la grafia più frequente; a parità, quella del prodotto più rilevante (che viene prima nel file).

### Nomi (`stripPackaging(name)`, nuova, usata da `cleanProductName` e da `tidyRows`)

- Toglie ovunque nel nome un peso o un volume con la sua unità (`500g`, `g 500`, `GR250`, `62 g. x 2`, `200g x 10`, `KG 1`, `0,5l`, `33 cl`) e i moltiplicatori soli (`10x`, `x4`),
  tranne quando il numero dice le proteine («20g High Protein», «80 g di proteine», «HiPro 15g proteine»).
- Toglie in coda la confezione dopo una virgola («, Sacchetto», «, Scatola», «, Astuccio», «, Vaschetta») e i separatori rimasti soli.
- Se dopo la pulizia restano meno di 2 lettere, il nome resta com'era.

### Lingue (`isForeignName`)

- Si aggiungono parole spagnole, scandinave e tedesche che in italiano non esistono: queso, arroz, bebida, sabor, hueso, huevo, lonchas, macarrones, galletas, tomates, pelées, entières,
  concentré, tomaten, gepelde, geschnitten, leicht, vegansk, flaske, vanilje, melkefri, glutenfri, paquets, voraussichtlich, smag, fersken.

### Forme di legumi e cereali (`formLabel`, esteso)

- Solo nomi che COMINCIANO con la famiglia e non dicono già la forma (secco, lessato, cotto, al vapore, pronto, in scatola, precotto, bollito, al naturale, surgelato, decorticato, farina, zuppa, crema, pasta, bevanda, drink...).
- Legumi (ceci, fagioli, lenticchie, fave, piselli, cicerchie): da 250 kcal per 100 g «(secchi)» / «(secche)», sotto 160 «(lessati)» / «(lessate)».
- Cereali (riso, farro, orzo, quinoa, couscous): da 300 kcal «(crudo)», sotto 180 «(cotto)».
- In mezzo niente etichetta (una zuppa, un'insalata, un dato dubbio): non si indovina.
- Come «(preparato)», l'etichetta si aggiunge solo se il nome resta entro 60 caratteri, e il ripasso è idempotente (un nome con la forma non ne riceve un'altra).

## Rapporto

- `foods-it.meta.json` → `tidy`: in più `brandsUnified` (righe con la marca cambiata) e `namesTrimmed` (nomi senza peso o confezione); `labelled` conta anche le nuove forme.

## Test

- `test/dictionary-build.test.js`: `unifyBrands` (grafie, parentesi, alias, la più frequente vince, a parità la prima), `stripPackaging` (gli esempi veri sopra, le proteine restano,
  nomi senza peso intatti), `isForeignName` (le nuove parole; «Chili sin carne» e i nomi inglesi restano), `formLabel` (soglie, generi, nomi che dicono già la forma, piatti), `tidyRows` idempotente.
- `test/foods-it-data.test.js` resta verde sul file ripassato (ogni riga supera di nuovo i controlli; rapporto coerente).
- Ricerca a mano dopo il ripasso: «ceci», «lenticchie», «riso», «rio mare», «coca cola», «pasta»: stessi prodotti in cima, nomi e marche più puliti.

## Risultato del ripasso (2026-12-06)

- 75.431 righe lette, 75.333 scritte: 35 doppioni emersi dopo l'unificazione delle marche, 63 nomi in altre lingue.
- 2.548 righe con la marca unificata, 200 nomi senza peso o confezione, 1.324 forme aggiunte (ceci, lenticchie, fagioli, riso, farro, quinoa, couscous).
- Secondo ripasso: nessun cambiamento. `node --test`: 563 verdi.

## Cosa è cambiato strada facendo

- Le parole di forma non bastavano: snack e piatti che cominciano con la famiglia («Quinoa soffiata», «Ceci tostati», «Fave di cacao», «Riso Su Riso», «Riso di konjac», «Riso venere con verdure»)
  ricevevano un'etichetta falsa. Ora anche i connettori (con, e, al, alla…) e una lista di parole da snack e dolci fermano l'etichetta.
- «Paquets» e «Voraussichtlich» non sono più parole straniere ma rumore da togliere: facevano sparire prodotti italiani («Spaghettoni N°7 Barilla 500 GR, 6 Paquets»).
- I grammi subito dopo «protein» restano («High protein 20g caramello salato»).
- Resta un piccolo prezzo noto: i prodotti italiani con una parola spagnola nel nome («Riso Gallo Riso Inverni Arroz Arbório», «Galletas Krumi») escono dal dizionario.
- `sw.js` VERSION non cambia qui: le PR aperte (codice a barre, notifiche, Play Store) la portano già avanti, e l'ultima che entra deve alzarla di nuovo perché le app web scarichino il file nuovo.

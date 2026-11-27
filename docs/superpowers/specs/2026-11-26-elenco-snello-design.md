# Elenco snello e pulizia del dizionario grande (design doc, 2026-11-26)

Approvato il 2026-11-26 («Sì, procedi») e fatto: i numeri veri sono in «Risultato», in fondo. L'utente ha scelto la strada B (elenco snello e filtro per marca) e ha chiesto una «mini revisione» del dizionario
(circa il 30% in meno, per togliere ridondanza). Questo documento dice cosa si fa, cosa no e perché il 30% non è il numero giusto.

## Perché

Cercando «yogurt» escono 2.866 prodotti e i primi 162 si chiamano tutti solo «Yogurt» (94 marche diverse, da 37 a 162 kcal): sembrano uguali e nascondono i prodotti con un nome vero. Cause misurate:

- la ricerca mette per prime le voci che si chiamano esattamente come si è scritto: giusto per «Nutella» (5 voci), sbagliato per un nome generico con centinaia di voci;
- su Open Food Facts quei prodotti hanno davvero solo «Yogurt» come nome (controllati alcuni record: il gusto non è in nessun altro campo);
- le marche sono una coda lunga: 409 marche, le prime 10 coprono il 28% dei risultati. Raggruppare tutto per marca darebbe circa 530 righe, e non scioglie il muro in cima: i 162 «Yogurt» vengono da 94 marche, 1-3 per marca, quindi sparirebbero solo dentro cartelle quasi vuote.

## Quanta ridondanza c'è davvero (misurata sul file del 26/11, 100.000 righe)

| Regola | Righe | Quota | Si toglie? |
| --- | --- | --- | --- |
| stesso nome, stessa marca, kcal entro il 10% (stesso prodotto con più codici) | 4.592 | 4,6% | sì, resta la più rilevante |
| nome in francese o tedesco con parole inequivocabili («aux», «avec», «sans», «mit», «und»...) | 938 | 0,9% | sì |
| marca che non è una marca («Yogurt», «Bio», «Burro»...) | 263 | 0,3% | no: si toglie solo la marca |
| stesso nome e marca, kcal molto diverse (Nesquik in polvere e pronto da bere) | 1.274 | 1,3% | no: sono prodotti diversi |
| senza marca e uguali a una voce curata | 362 | 0,4% | no: la ricerca le nasconde già |

Quindi la ridondanza vera è circa il 5,5% (circa 5.500 righe). L'ultimo 30% del file (posti 70.001-100.000) non è ridondanza: il 99% ha la marca, il 94% il prefisso italiano del codice, e sono prodotti veri
(«Tortellini con prosciutto crudo · Pigi», «Hamburger bovino adulto bio · Marfisi»): la coda nostrana che i tester cercavano. Tagliare il 30% vorrebbe dire togliere prodotti unici, non doppioni; con l'elenco snello la coda non dà
fastidio (sta in fondo) e pesa poco: il 30% in meno farebbe risparmiare circa 0,7 MB nell'APK e circa 9 MB di memoria mentre si cerca.

## Obiettivi, non obiettivi, anti-obiettivi

- Obiettivi: (1) la prima schermata di una ricerca larga mostra prodotti con un nome vero, non un muro di righe uguali; (2) con un tocco si restringe a una marca; (3) meno doppioni e meno rumore nel file.
- Non obiettivi: raggruppare per marca in cartelle (si può costruire sopra il filtro se serve); cambiare le regole di ammissione (scansioni, completezza); toccare `storage.js`, `log.js`, `store.js`, `validation.js`.
- Anti-obiettivi: perdere prodotti veri per arrivare a un numero; rallentare la ricerca; cambiare i valori nutrizionali di una voce; far sparire dai Recenti i prodotti già registrati.

## Approcci considerati

- **A. Cartelle per marca**: righe «Marca · N prodotti» che si aprono. Compatta, ma ~530 righe per «yogurt», nasconde i prodotti più popolari e non scioglie il muro in cima (94 marche con 1-3 «Yogurt» ciascuna).
- **B. Elenco snello e filtro per marca** [scelta dell'utente]: prima i prodotti con un nome vero; sotto la barra le marche principali con il numero di prodotti; un tocco restringe. Niente è nascosto.
- **Taglio del 30%**: o per rilevanza (si perde la coda nostrana), o chiedendo almeno una scansione (circa 74.000 prodotti, stima: richiede di riscaricare l'esportazione da 1,5 GB). Non lo consiglio: è un taglio di copertura, non di ridondanza.
- **Pulizia mirata** [scelta]: solo le righe davvero ridondanti, circa 5,5%.

## Progetto

### 1. Ricerca (`src/data/foodIndex.js`)

- **Nomi uguali, quando sono tanti**: se i prodotti il cui nome è esattamente quello cercato sono più di 8, non passano avanti: vanno dopo i prodotti con un nome più descrittivo che iniziano con la parola cercata. Fino a 8 (come «Nutella») restano in cima.
  L'ordine dentro le fasce non cambia (rilevanza in Italia).
- **Filtro per marca**: `search(query, { brand, facets })`. `brand` (la chiave della marca, come `nameKey`) tiene solo i prodotti di quella marca; il totale conta solo quelli. `facets: N` aggiunge al risultato `brands: [{ key, label, count }]`:
  le N marche con più prodotti tra quelli che corrispondono alla ricerca (calcolate senza il filtro, così non cambiano quando se ne sceglie una), solo marche con almeno 3 prodotti, e solo se sono almeno 2.
- `bigDictionary.js` e il Worker inoltrano `brand` e `facets` e restituiscono `brands`.

### 2. Pannello alimenti (`src/ui/foodPanel.js`, `index.html`)

- Prima pagina di 12 prodotti di marca (poi «Mostra altri» ne aggiunge 40 alla volta); il pulsante non mostra più il totale (2.826 spaventa e non serve).
- Riga di marche `#food-brands` sotto la barra di ricerca: chip «Marca · N», scorrevole; il chip scelto è evidenziato e un secondo tocco toglie il filtro. Compare solo se `brands` ha almeno 2 marche.
- Con una marca scelta l'elenco mostra solo i prodotti di quella marca (le voci curate e le tue si nascondono: non hanno marca) e le righe non ripetono la marca. Scrivere un'altra ricerca toglie il filtro.
- L'ultima ricerca vince, come oggi.

### 3. Pulizia del dizionario (`scripts/lib/dictionary.mjs`, `scripts/build-dictionary.mjs`, `src/data/foods-it.tsv`)

- Funzioni pure e provate: togliere i doppioni (stesso nome e marca, kcal entro il 10% più 5, resta la prima = la più rilevante); togliere i nomi con parole francesi o tedesche inequivocabili (niente lettere con dieresi: «würstel» e «crêpes»
  sono parole usate in Italia); azzerare la marca se è una parola generica di una lista esplicita e corta (`NOT_A_BRAND`: «Yogurt», «Bio», «Burro», «Latte», «Miele», «Contorno»; «Pan» e «Panna» restano com'erano: sono ambigue, «Panna» è anche un'acqua).
- Si applicano nel costruttore (dopo i doppioni e prima del tetto, quindi una rigenerazione dall'esportazione le include) e a un dizionario già generato: `npm run build:dictionary -- src/data/foods-it.tsv` lo ripassa
  senza riscaricare nulla (circa 5.500 righe in meno, circa 94.500 prodotti). `foods-it.meta.json` registra quante righe ha tolto ogni regola.

## Scelte mie (da controllare)

- Le soglie: più di 8 nomi uguali; 12 prodotti nella prima pagina; marche con almeno 3 prodotti, al massimo 8 chip; doppioni entro il 10%.
- Nascondere le voci curate con una marca scelta: senza, il filtro sembrerebbe non funzionare («Yogurt 7 tipi» resterebbe in cima).
- Togliere il totale da «Mostra altri».
- Non si toccano il tetto di 100.000 né le regole di ammissione.

## Test e verifica

- `test/foodIndex.test.js`: nomi uguali pochi o tanti, filtro per marca, marche (conteggio, minimo, etichetta), con `exclude`, pagine coerenti con il filtro.
- `test/bigDictionary.test.js`: `brand` e `facets` arrivano all'indice e `brands` torna indietro.
- `test/dictionary-build.test.js`: le tre regole di pulizia, il costruttore, il ripasso di un dizionario già generato.
- `test/foods-it-data.test.js`: nel file consegnato non restano doppioni, nomi con parole straniere né marche generiche; la contabilità del rapporto torna (unici = scritti + tagliati dal tetto + tolti dalla pulizia).
- `test/markup.test.js`: i nuovi elementi del pannello nell'ordine giusto.
- Browser: «yogurt», «latte», «pasta», «biscotti»: prima schermata varia, chip, filtro, «Mostra altri», Recenti, ricerca in corsa; poi `node --test`, `npm run build:css`.

## Risultato (misurato il 2026-11-26)

**Il file.** Da 100.000 a 94.457 prodotti (−5.543, −5,5%): doppioni quasi identici 4.605 (la stima era 4.592), nomi in francese o tedesco 938, e in più 230 marche azzerate (la riga resta, senza marca; la stima era 263).
Il rapporto lo scrive: `counts.tidied` 5.543 = `tidy.duplicates` 4.605 + `tidy.foreign` 938, `tidy.brandsCleared` 230. Peso: 6.228.751 → 5.908.002 byte (−5,1%), con gzip 2.420.532 → 2.305.158 (−4,8%). Il «30% in meno» non c'è:
la ridondanza vera era il 5,5%, il resto è la coda nostrana, che sono prodotti veri. Ripassarlo non cambia più nulla (provato: file identico byte per byte).

**La ricerca** (Node, mediana di 9 prove, prima pagina da 12 con le marche; indice dei 94.457 prodotti costruito in circa 390 ms):

| Ricerca | Prodotti trovati | Con le marche | Senza marche |
| --- | --- | --- | --- |
| yogurt | 2.637 | 15,8 ms | 15,9 ms |
| latte | 3.876 | 17,8 ms | 19,1 ms |
| pasta | 2.650 | 14,6 ms | 15,4 ms |
| biscotti | 1.463 | 13,8 ms | 19,7 ms |
| nutella | 22 | 13,3 ms | 13,8 ms |
| «a» (la più larga) | 25.861 | 32,8 ms (al massimo 37,9) | 25,7 ms |
| «co» | 17.802 | 29,0 ms | 21,0 ms |

Le marche costano al massimo 8 ms in più, e solo nelle ricerche larghissime («a», «co»); nelle altre la differenza è dentro il rumore delle misure. Si calcolano solo sulla prima pagina: le pagine dopo («Mostra altri») non le calcolano.
I prodotti che si chiamano esattamente «Yogurt» passano da 162 a 126 (sempre 94 marche): non sono più in cima, e quelli che restano hanno marca o kcal diverse (la pulizia non li unisce).

**Nel browser** (pannello integrato, dati veri, profilo di prova):

- «yogurt»: 13 righe, cioè la voce curata più 12 prodotti con un nome vero («Yogurt Greco bianco magro · Fior Fiore Coop», «Yogurt al latte fieno intero · Alpenspitz»...); 8 chip da «Coop · 84» a «Stuffer · 50», nessun chip «Yogurt» né «Bio»;
  «Mostra altri» senza numero. «Mila · 64»: 12 righe di Mila, nessuna voce curata, senza la marca in ogni riga; «Mostra altri» ne aggiunge 40 (52); un secondo tocco sul chip toglie il filtro (di nuovo 13 righe).
- Il numero sul chip è quanto si raggiunge con «Mostra altri»: Granarolo 51 → 51 righe, Stuffer 50 → 50. Due chip toccati di fila lasciano l'elenco dell'ultimo; scrivere con un chip attivo toglie il filtro e rifà i chip; con la tastiera (Invio sul chip) il focus resta sullo stesso chip.
- «latte», «pasta», «biscotti»: stesso comportamento (chip, filtro senza voci curate né marca nelle righe, «Mostra altri»). «nutella»: «Nutella · Ferrero» e «Nutella» sono i primi prodotti di marca, dopo le voci curate di sempre.
- Un prodotto già nel diario e tolto dal file («Soja Milch (Alpro)», un nome tedesco) compare ancora nei Recenti. Con il file mancante (server di prova che risponde 404): solo voci curate, «I prodotti di marca non sono disponibili in questo momento.», nessun chip, Recenti intatti.
- Console senza errori; con il file mancante compaiono solo i 404 voluti (più due richieste rifiutate dal server di prova appena avviato, estranee all'app).

**Non provato:** un telefono Android (WebView) e il dito sui chip (lo scorrimento di lato è stato visto solo con il mouse: su desktop sotto i chip compare la barra di scorrimento, come per le porzioni), un service worker vero.

**Dettagli decisi strada facendo** (nel registro del lavoro, non nel piano): scegliendo una marca si azzera anche il pulsante «Mostra altri» (una pagina in viaggio non arriva più e resterebbe «Carico…»); i chip si riscrivono solo se cambiano le marche, il chip scelto si evidenzia sul posto
(altrimenti il focus da tastiera si perdeva a ogni caricamento); se il Worker cade a metà, i chip restano e il filtro si può togliere; il suggerimento a ricerca vuota dice «oltre 90.000» (non più «oltre 100.000»).

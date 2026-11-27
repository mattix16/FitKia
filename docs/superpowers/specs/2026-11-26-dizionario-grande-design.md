# Dizionario grande: fino a ~100.000 prodotti italiani da Open Food Facts (design doc, 2026-11-26)

Approvato dall'utente il 2026-11-26 ("Sì, procedi"), compresa la licenza aperta (ODbL) per il file del dizionario e il download dell'esportazione di Open Food Facts.
Aggiornato a lavoro finito: ciò che segue descrive quello che è stato costruito (le scelte cambiate rispetto alla prima stesura sono nella sezione "Cosa è cambiato strada facendo").

## Perché

I tester non trovano molti alimenti, soprattutto prodotti italiani di marca. Il dizionario curato a mano (563 voci) non basta e scriverlo a mano è lento. I competitor vantano un milione
di voci, ma mal formate: l'obiettivo di Fitkia è coprire almeno metà dei prodotti italiani (circa 100.000 voci) con una qualità più alta, offline e con ricerca istantanea.

## Numeri misurati (esportazione del 23/11/2026, scaricata il 26/11/2026: 1,54 GB, non "circa 1 GB")

- 4.929.745 prodotti in tutto; **274.391** hanno l'Italia tra i paesi di vendita (metà sarebbero 137.000).
- Controlli sui valori (kcal, proteine, carboidrati, grassi): scartati 45.083 senza valori, 12.385 con kcal incoerenti con i macro, 2.339 con kJ e kcal discordanti, 989 impossibili, 805 tutti a zero.
  Altri scarti: 10.915 senza nome o con nome scadente, 577 con codice non valido, 1.158 con errori di qualità segnalati da Open Food Facts, 71.545 senza prove di vita.
- Restano **128.595** prodotti validi; **9.553** sono doppioni (stesso nome, marca e kcal): 119.042 unici. Il tetto di 100.000, per punteggio, ne taglia 19.042 (i meno rilevanti in Italia).
- Quindi 100.000 è raggiunto con tutto ciò che supera i controlli; 137.000 (metà dei prodotti italiani) richiederebbe di includere prodotti senza alcuna prova di vita e con schede poverissime: lo sconsiglio.

## Obiettivi, non obiettivi, anti-obiettivi

- Obiettivi: (1) fino a ~100.000 prodotti venduti in Italia, in ordine di rilevanza; (2) un solo comando rigenera il dizionario dall'esportazione di Open Food Facts, con un rapporto di cosa è stato scartato e
  perché; (3) ricerca nell'app in pochi millisecondi anche a 100.000 voci, senza bloccare l'interfaccia; (4) le voci curate (563) restano per prime; (5) citazione di Open Food Facts visibile e file dei dati
  pubblico con licenza ODbL.
- Non obiettivi: ricerca online, scanner di codici a barre, micronutrienti, modifiche a `storage.js`, `log.js`, `store.js`, `validation.js`.
- Anti-obiettivi: valori sbagliati "perché c'erano"; rallentare l'avvio dell'app; più memoria del necessario; perdere il funzionamento offline; far sparire dai Recenti i prodotti già registrati.

## Approcci considerati

- Indice invertito costruito all'avvio: flessibile, ma 300–600 ms di costruzione e molta memoria a 100.000 voci. Scartato.
- Database (SQLite o IndexedDB): un plugin nativo o un adattatore web in più, complessità senza guadagno a questa dimensione. Scartato.
- Dizionario in pezzi per iniziale: le voci andrebbero duplicate per ogni parola e le ricerche a più parole si complicano. Scartato.
- **File di testo in ordine di rilevanza, ricerca per inizio di parola su stringhe corte, in un Worker** [scelto]: niente indice da costruire, poca memoria, ricerca in pochi millisecondi, e lo stesso codice puro gira in Node per i test.

## Progetto

### Pipeline (`scripts/build-dictionary.mjs`, regole pure in `scripts/lib/dictionary.mjs`)

- Input: `en.openfoodfacts.org.products.csv.gz` (percorso da riga di comando, mai dentro il progetto), letto in streaming (1,5 GB compressi, circa 90 secondi, 200–270 MB di memoria).
  Le stringhe conservate si copiano (`detach`): una "fetta" del blocco letto dal file terrebbe vivo l'intero blocco e la memoria si esaurirebbe.
- Si tengono i prodotti con `countries_tags` che contiene `en:italy`. Ogni scarto conta nel rapporto, per motivo (a video e in `foods-it.meta.json`).
- Controlli: codice a barre di 8–14 cifre; nome presente e pulito; kcal, proteine, carboidrati e grassi per 100 g numerici, arrotondati come saranno salvati (kcal intere, macro a un decimale) e controllati DOPO
  l'arrotondamento, così ogni riga del file supera di nuovo gli stessi controlli; ognuno ≥ 0, macro ≤ 100, loro somma ≤ 100,5, kcal ≤ 900; zuccheri non oltre i carboidrati e saturi non oltre i grassi;
  kcal coerenti con 4P+4C+9G (margine del 15%, almeno 12 kcal) oppure spiegate da fibre (2 kcal/g) e polioli (2,4 kcal/g invece di 4: flag `f`) o dall'alcol dichiarato (7 kcal/g: flag `a`);
  se ci sono sia kJ sia kcal devono coincidere; tutto a zero solo per acque, bibite senza zuccheri, tè e tisane, sale e dolcificanti; niente errori di qualità segnalati da Open Food Facts;
  prove di vita: almeno una scansione o una scheda completa almeno al 45%.
- Nome ripulito: spazi, virgolette e parentesi spaiate, emoji, peso in coda ("200 gr", "GR. 50X4"), punteggiatura ai bordi, TUTTO MAIUSCOLO e parole urlate dentro un nome misto in maiuscole e minuscole normali,
  prima lettera maiuscola, al massimo 60 caratteri; scartati gli alfabeti non latini, gli indirizzi web e i segnaposto ("test", "Caricamento…"). Marca: la prima, senza forma societaria (SpA, S.r.l., GmbH, B.V., Co.),
  con le iniziali maiuscole, al massimo 24 caratteri.
- Doppioni: stessa chiave (nome, marca, kcal arrotondate a 5) = si tiene il più rilevante.
- **Ordine = rilevanza in Italia**, non le scansioni nel mondo (in cima finirebbero Cristaline e il cioccolato Lindt francese): piazzamento tra i prodotti scansionati in Italia (`top-N-it-scans-AAAA`), Italia come paese
  che lo scansiona di più, prefisso italiano del codice a barre (GS1 800–839), venduto solo in Italia; le scansioni mondiali pesano (in scala logaritmica) la metà se nessuno in Italia lo ha scansionato; poi completezza,
  marca e porzione. Poi il tetto di 100.000.
- Uscita: `src/data/foods-it.tsv` (una riga per prodotto, già in ordine) e `src/data/foods-it.meta.json` (formato, data dell'esportazione, conteggi, scarti per motivo, licenza), `src/data/LICENSE-OFF.md`.

### Formato del file

Intestazione `#fitkia-foods v1`, poi una riga per prodotto, colonne separate da tabulazione: `codice, nome, marca, kcal, proteine, carboidrati, grassi, porzione (g, 0 se manca), flag ("a" = alcol, "f" = fibre o polioli)`.
Righe con LF (`.gitattributes`: `text eol=lf -diff linguist-generated`). L'id nel diario è `off-<codice>`: stabile, mai riusato. Pesa 6,2 MB (2,4 MB con gzip, 1,8 MB con brotli).

### Ricerca (`src/data/foodIndex.js`, pura; `src/data/searchText.js` con le utilità di testo condivise con `foods.js`)

- `createFoodIndex(testo)` rifiuta un file di un'altra versione; per ogni prodotto tiene due stringhe corte, " nome parole | marca parole " senza accenti e la stessa con le parole ridotte alla radice (singolare e plurale
  coincidono). Si costruisce in circa 280 ms e usa circa 30 MB.
- `search(query, { limit, offset, exclude })`: ogni parola cercata (senza parole di servizio, ridotta alla radice) deve essere l'inizio di una parola del nome o della marca. Quattro fasce, dentro una fascia vale l'ordine del
  file: nome uguale; parole intere nel nome con la prima del nome uguale alla prima cercata; parole intere altrove (anche nella marca) o nome che inizia come si è scritto; inizi di parola. `exclude` toglie i nomi che
  l'elenco curato mostra già (senza doppioni, e con il totale giusto per le pagine). Peggior caso misurato: 14–27 ms.
- `src/data/bigDictionary.js` (lato app: voci nel formato dell'app, ricostruzione dal diario, caricamento pigro, stato) + `src/data/foodsWorker.js` (Worker): il file si carica alla prima apertura del pannello in un Worker;
  se il Worker non parte o non riesce a caricare si ripiega sullo stesso thread; se anche quello fallisce il pannello mostra solo le voci curate e lo dice.

### Integrazione (`src/ui/foodPanel.js`)

- Ordine nel pannello: i tuoi alimenti, le voci curate, poi i prodotti del dizionario grande, 40 alla volta ("Mostra altri"; la prima pagina è di 12 e c'è il filtro per marca: vedi `2026-11-26-elenco-snello-design.md`). Le voci curate e le tue compaiono subito; i prodotti di marca arrivano dopo.
  L'ultima ricerca vince: la risposta in ritardo di una ricerca precedente si scarta.
- Una riga di un prodotto grande mostra nome e marca in grigio, poi la porzione scritta sulla confezione (se c'è) e le kcal; nel diario il nome è "Nome (Marca)" (la marca si aggiunge solo se il nome non la contiene già).
  Sotto la lista: "Prodotti di marca: dati di Open Food Facts (© contributori, licenza ODbL). Controlla sempre l'etichetta." In Impostazioni, la scheda "Fonti dei dati".
- Recenti: un prodotto `off-…` si ricostruisce dalla sua ultima voce del diario (valori scalati sui grammi), quindi compare subito anche con il dizionario non ancora caricato, o mancante: non sparisce mai.
- `sw.js`: i moduli (compreso il Worker) stanno nel precache obbligatorio; il file del dizionario (6 MB) si scarica "al meglio" all'installazione (se la rete cade l'app si installa lo stesso) e, se manca, si salva la prima volta
  che serve (cache-first). `www/` e Android: il file sta in `src/data/`, quindi arriva da solo (6,7 MB in `www/`).
- Licenza: `src/data/foods-it.meta.json` e `src/data/LICENSE-OFF.md` (ODbL), README (Privacy e Fonti), citazione sotto i risultati e in Impostazioni.

## Cosa è cambiato strada facendo

- **L'ordine**: la prima stesura ordinava per scansioni nel mondo; guardando il file vero in cima c'erano prodotti francesi e tedeschi. Ora conta la rilevanza in Italia (vedi sopra).
- **Soglia di vita**: dal 50% al 45% di completezza della scheda per i prodotti mai scansionati (le schede si raggruppano a 0,425 e 0,475: il tetto di 100.000 lascia fuori i meno rilevanti). I campioni di quella fascia
  hanno la stessa qualità apparente delle altre.
- **Fibre e polioli**: le kcal ufficiali li contano a 2 e 2,4 kcal/g; senza questa regola il controllo scartava 1.302 prodotti veri (piselli, lenticchie, farina di cocco, caramelle senza zuccheri).
- **Zero**: acque, bibite senza zuccheri, tè e tisane, sale e dolcificanti possono valere zero.
- **Il file del dizionario non è nel precache obbligatorio**: un download di 6 MB che cade non deve poter impedire l'installazione dell'app.
- **Memoria della pipeline**: le stringhe conservate si copiano; senza, la lettura esauriva 4 GB di memoria dopo un milione di righe.
- **Elenco snello e pulizia** (dopo la prima consegna): un'elenco che non è più un muro di righe uguali, il filtro per marca e una pulizia di circa il 5,5% della ridondanza vera (doppioni quasi identici, nomi in francese o tedesco,
  marche finte). Vedi `2026-11-26-elenco-snello-design.md`; il file consegnato ha circa 94.500 prodotti (il tetto resta 100.000: una rigenerazione dall'esportazione li riempie con prodotti buoni).

## Scelte mie (da controllare)

- Il file sta nel repository (6,2 MB, cresce ogni volta che si rigenera): è anche il modo più semplice di "offrire" il database, come chiede la licenza.
- Controlli più severi di quelli del dizionario curato: meglio meno voci e giuste. Il numero finale lo decide il tetto di 100.000, non un obiettivo fisso: i 19.042 validi tagliati sono i meno rilevanti in Italia.
- Caricamento solo alla prima apertura del pannello alimenti, non all'avvio: l'avvio dell'app non cambia. A freddo il primo risultato di marca arriva circa mezzo secondo dopo l'apertura (misurato sul computer).
- Porzioni: una sola, "1 porzione", dai grammi indicati da Open Food Facts (se ci sono); le etichette a pezzi restano alle voci curate.
- Valori coerenti ma sbagliati (per porzione invece che per 100 g, macro scambiati in modo coerente) non si possono riconoscere dai soli numeri: restano un rischio, dichiarato sotto i risultati.

## Test

- `test/dictionary-build.test.js` (pipeline pura, righe di esempio): pulizia dei nomi e delle marche, ogni controllo accetta e scarta quello che deve, punteggio, doppioni, formato della riga, il costruttore riga per riga.
- `test/foods-it-data.test.js` (sul file generato): intestazione, almeno 20.000 righe, codici validi e unici, nomi e marche puliti, valori coerenti (ogni riga supera di nuovo i controlli), prodotti noti nei primi posti,
  prevalenza di prodotti italiani in cima, peso sotto il budget, rapporto coerente con il file, licenza.
- `test/foodIndex.test.js`: corrispondenza per inizio di parola, radici, parole di servizio, ordine, pagine, `exclude`; tempi di caricamento e ricerca sul file vero; i prodotti noti escono per primi.
- `test/bigDictionary.test.js`: voci nel formato dell'app, ricostruzione dal diario, protocollo del Worker (con un Worker finto), ripiego, caricamento pigro e fallimenti.
- `test/sw.test.js`: esegue `sw.js` con una cache finta: precache obbligatorio, dizionario "al meglio", salvataggio alla prima richiesta. `test/markup.test.js`: i nuovi elementi del pannello.
- Browser (pannello integrato): prodotti noti, "Mostra altri", "+", Recenti ricostruiti, file mancante, ricerche in corsa, scheda in Impostazioni. Non provati: un telefono Android (WebView) e un service worker vero
  (il pannello integrato non permette di registrarlo).

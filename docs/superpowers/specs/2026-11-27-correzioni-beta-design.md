# Correzioni dal Beta Testing Report (design doc, 2026-11-27)

Approvato («Sì, procedi») ed eseguito: i numeri veri sono in «Risultato», in fondo. Il report dei tester («Beta Testing Report – Fitkia», 26/11/2026, voto 8/10, provato su `main` al commit `9e9d646` con 253 ricerche e un'analisi dei 100.000 prodotti) elenca 18 svantaggi e 15 vantaggi.
Questo documento classifica ogni punto dopo averlo verificato sul codice e sui dati, dice come si corregge, in che ordine e cosa resta fuori. Il report è stato fatto PRIMA del lavoro sull'elenco snello (marche, 12 righe per pagina,
pulizia del dizionario), che ne chiude già una parte (S4 in parte, S16 in parte).

## Metodo

Ogni punto è stato verificato prima di essere accettato: i difetti dell'interfaccia riprodotti nel browser (schermo 375×812), gli altri letti nel codice e misurati sul file `foods-it.tsv` (94.457 prodotti).
Per ogni correzione: un test che prima fallisce (logica pura), oppure una verifica nel browser (interfaccia); poi `node --test` intero. I vantaggi del report sono la lista di cosa NON deve peggiorare (sezione «Da proteggere»).

## I punti, verificati

| ID | Problema (gravità del report) | Verificato | Causa | Correzione | Lavoro |
| --- | --- | --- | --- | --- | --- |
| S1 | Nessuna tolleranza ai refusi (alta) | Sì, nel codice: si cerca solo per inizio parola e sottostringa | nessuna ricerca approssimata, nessun «Forse cercavi» | parole simili (distanza di modifica 1-2), prima sul dizionario curato; avviso «Forse cercavi «banana»?» con tasto per cercare ciò che si è scritto | 1 |
| S2 | Stesso nome, valori opposti: il «Caffè» da 1 a 397 kcal (alta) | Sì, sui dati: tra 79 righe con «caffè» come parola, 16 sotto 20 kcal e 35 sopra 200 | Open Food Facts mette sotto lo stesso nome i valori del preparato e della polvere | etichetta «(preparato)» o «(in polvere)» nel nome per le famiglie ambigue; sulle righe uguali nella stessa lista, le kcal per 100 g | 2 |
| S3 | Il «+» aggiunge 100 g ai prodotti senza porzione (media) | Sì: 83,0% dei prodotti (78.368) non ha porzione. Anche porzioni incredibili («De Cecco Spaghetti · 200 g») | `bigFood` non ha porzioni se manca il dato; `defaultServing` ripiega su 100 g | porzione tipica per famiglia (pasta e riso 80 g, biscotti 30 g, yogurt 125 g...), con tetto alle porzioni dichiarate assurde | 3 |
| S4 | Doppioni e nomi poco utili (media) | In parte: la pulizia dell'elenco snello ha già tolto 4.605 doppioni quasi identici. Restano 587 righe chiamate come la marca e 412 gruppi con stesso nome e marca ma kcal oltre il doppio | marche-azienda (Conad, Granarolo...) come nome di prodotto | le righe «nome = marca» scendono in fondo (non si cancellano: «Coca Cola», «Nutella», «Fanta» sono prodotti veri); kcal per 100 g sulle righe uguali | 2 |
| S5 | Numeri e articoli non capiti (media) | Sì: «una mela» trova uno yogurt, «100g di pasta» nulla | gli articoli non sono parole di servizio; i numeri sono parole | `parseQuery`: via articoli, quantità e unità; la quantità diventa i grammi proposti | 5 |
| S6 | Home aperta a metà dopo l'onboarding (media) | RIPRODOTTO: `scrollY` 522 px, l'anello a −228 px | la pagina non torna in cima quando compare la Home | scroll in cima al passaggio onboarding → app | 4 |
| S7 | Nessuno scanner del codice a barre (bassa) | Sì (funzione che manca) | | ricerca per codice a barre scritto o incollato; la fotocamera solo con il tuo OK (permesso nuovo) | 9 |
| S8 | Voci attese mancanti (media) | Sì: fast food, «rughetta», «chiara d'uovo», «pasta fredda», «french fries», «carne trita», «granoturco» | dizionario curato | voci e alias nuovi, con valori verificati | 6 |
| S9 | Acqua sul giorno sbagliato (bassa) | RIPRODOTTO, ma in Progressi (non in Home, dove la scheda è nascosta): con ieri aperto, «+250 ml» scrive su oggi e non c'è nessun avviso | acqua, peso e integratori usano sempre `todayKey()` | seguono il giorno aperto, con la striscia «Stai modificando…» anche in Progressi | 8 |
| S10 | Alimento personale senza conferma (bassa) | Sì | dopo il salvataggio si ridisegna solo l'elenco | il pannello apre l'alimento appena creato, pronto da aggiungere, con messaggio e «Annulla» | 7 |
| S11 | La ricerca resta piena dopo il «+» (bassa) | Sì | scelta voluta per aggiungere più voci dalla stessa lista, ma costringe a cancellare | il testo resta e si seleziona toccando il campo: scrivere lo sostituisce | 7 |
| S12 | Sinonimi che rubano il primo posto (bassa) | Sì: «supplì» è alias di Arancino; «the» non è alias di Tè (esce Estathé); «Crema di nocciole e cacao» per «nutella» non dice perché | alias e nessuna indicazione del sinonimo trovato | si mostra il sinonimo («Crema di nocciole e cacao · Nutella»); alias corretti | 6 |
| S13 | Macro oltre l'obiettivo non segnalati (bassa) | Sì: l'anello diventa rosso, le barre no | `renderMacros` non ha lo stato «oltre» | barra e numero in rosso oltre il 100% | 8 |
| S14 | Peso iniziale non registrato (bassa) | RIPRODOTTO: «Peso» in Home resta «—» | `saveProfile` non scrive la pesata | `createProfile` salva profilo e prima pesata insieme (solo per chi fa l'onboarding) | 4 |
| S15 | Errori che restano nel modulo (bassa) | RIPRODOTTO: «Altezza tra 100 e 250 cm.» resta dopo aver scritto 178 | gli errori si disegnano solo all'invio | l'errore di un campo sparisce appena il campo è valido; «Scegli il sesso» | 4 |
| S16 | Righe alte (bassa) | In parte fatto (chip delle marche, prime 12 righe). Resta l'altezza della riga (16 px di spazio sopra e sotto) | `.eating-button` ha `p-4` anche nel foglio | righe del foglio alimenti più compatte, bersaglio ≥ 44 px | 7 |
| S17 | Piccole incoerenze di testo (bassa) | Sì: «P 6.8 g» col punto, «M» per martedì e mercoledì, «1 pesi» e «1 pasti preferiti» | formattazione fuori da `Intl`; `weekday: 'narrow'`; plurali fissi | virgola ovunque; Lu Ma Me Gi Ve Sa Do; plurali giusti; le sigle P/C/G scritte per esteso | 7, 8 |
| S18 | Invio nei grammi non aggiunge (bassa) | Sì | il campo non è in un modulo | Invio = «Aggiungi» (se valido) | 7 |

Dal testo del report (non in tabella): le sigle P, C, G non sono spiegate (in S17); i suggerimenti «ripetere le misure su un telefono di fascia media» e «scaricare il dizionario al primo avvio col Wi-Fi» non sono difetti.

## Progetto

Ordine = la priorità del report, con gli accorgimenti di dipendenza. Ogni punto elenca cosa cambia; le firme esatte stanno nel piano.

1. **Refusi (S1).** Modulo puro `src/data/spelling.js`: distanza di Damerau-Levenshtein con tetto, `createSpeller(parole)` e `correctQuery(query, speller)`. Le parole di almeno 4 lettere la cui radice non è una parola del dizionario si correggono con la più vicina
   (1 errore fino a 7 lettere, 2 da 8), a parità la più frequente. Si corregge SOLO se il dizionario curato non trova nulla per ciò che è scritto, e solo se la correzione trova qualcosa; se il testo scritto trova prodotti e il testo corretto ne trova meno di 3 volte tanti si lascia com'è
   («Mulino» non è un refuso; «Mozarella · Spinosa» è un prodotto isolato) e un tocco su «Cerca «…»» forza il testo scritto. Con zero risultati ovunque si prova anche il vocabolario del dizionario grande (nel Worker, richiesta `suggest`).
   Nel pannello, sopra l'elenco: «Forse cercavi «mozzarella»?» con il tasto «Cerca «mozarella»». Costo: solo quando non c'è risultato, qualche millisecondo sul curato, decine sul grande.
2. **Prodotti ambigui e righe uguali (S2, S4).** In `scripts/lib/dictionary.mjs` una regola pura `formLabel(name, kcal)` per le famiglie che hanno davvero due forme (caffè, espresso, orzo, cappuccino, tè e infusi, cioccolata calda): sotto 25 kcal per 100 g
   «(preparato)», sopra 150 «(in polvere)», solo se il nome non lo dice già e solo per nomi che COMINCIANO con la famiglia («Cioccolato fondente con caffè» non è caffè). Il file si ripassa con il ripasso già esistente.
   Nell'indice le righe «nome = marca» non contano come «nome uguale» e scendono in fondo alla loro fascia. Nel pannello, due righe con lo stesso nome e la stessa marca mostrano anche le kcal per 100 g.
3. **Porzioni (S3).** Modulo puro `src/data/portions.js`: `typicalPortion(name, kcal)` con regole per famiglia (valori LARN e porzioni comuni) e `saneServing(declared, typical)`. `bigFood` usa la porzione dichiarata se è credibile, altrimenti quella tipica
   («Porzione tipica · 80 g»), altrimenti 100 g come oggi. Il «+» resta immediato.
4. **Primo avvio (S6, S14, S15).** `render` riporta la pagina in cima quando si passa dall'onboarding all'app; `createProfile` in `store.js`; `clearFixedErrors(form, errors)` in `ui/forms.js` collegato ai moduli che mostrano errori; testo «Scegli il sesso».
5. **Frasi naturali (S5).** `parseQuery(testo) → { text, grams, count }` in `searchText.js`; gli articoli entrano tra le parole di servizio; «100g di pasta» → pasta, 100 g; «2 uova» → uova, 2 × la porzione di un uovo.
6. **Contenuti (S8, S12).** Alias nuovi (rughetta, chiara d'uovo, carne trita, french fries, granoturco, the/thè), voce «Pasta fredda» e le voci dei fast food più cercati con valori dalle tabelle ufficiali delle catene (uno per uno, con la fonte nel commento);
   `matchedAlias` mostra il sinonimo trovato nella riga; `supplì` esce dagli alias dell'arancino.
7. **Pannello (S10, S11, S16, S17, S18).** Invio nei grammi; ricerca che si seleziona al tocco; alimento tuo che si apre pronto con messaggio e «Annulla»; righe più compatte; `formatGrams` (virgola) e «Prot./Carb./Gras.» al posto di P/C/G.
8. **Giorni passati e riepilogo (S9, S13, S17).** `addWater`, `toggleSupplement`, `logWeight` ricevono il giorno (di default quello aperto); `renderWater` e `renderSupplements` leggono il giorno aperto; la striscia «Stai modificando…» anche in Progressi.
   Barre dei macro in rosso oltre il 100%. Striscia dei 7 giorni a due lettere; `describeBackup` con i plurali giusti.
9. **Codice a barre (S7).** Una ricerca di 8-14 cifre apre il prodotto per codice (`byCode` esiste già). La fotocamera: SOLO dopo la tua scelta (vedi sotto).
10. **Chiusura.** Misure (tempi di ricerca, peso del file), verifica nel browser di tutto, README, memoria, rilettura finale.

## Obiettivi, non obiettivi, anti-obiettivi

- Obiettivi: nessun refuso realistico porta a «Nessun risultato» o a un prodotto sbagliato; nessun valore ambiguo senza etichetta; il «+» non propone più 100 g quando c'è una porzione ragionevole; i difetti piccoli spariscono.
- Non obiettivi: nuovi nutrienti (fibre, zuccheri, sale), ricette con più ingredienti, promemoria, scaricare il dizionario al primo avvio col Wi-Fi, misure su un telefono vero (servono il telefono e te).
- Anti-obiettivi: rallentare la ricerca (oggi 18 ms di mediana: il tetto resta 100 ms), perdere prodotti veri per fare ordine, cambiare i valori nutrizionali di una voce, rompere i Recenti e il diario (`off-<codice>` non cambia), aggiungere dipendenze.

## Approcci considerati

- **Refusi.** (a) Distanza di modifica sul vocabolario, solo quando non c'è risultato [scelta]: semplice, prevedibile, senza indice nuovo. (b) Trigrammi su tutti i nomi: più tollerante ma 100.000 prodotti in memoria in più e risultati meno spiegabili.
  (c) Correzione sempre attiva: rischia di «correggere» marche vere. Per questo la regola dei prodotti di marca (il testo corretto deve trovarne almeno 3 volte più di quello scritto) e il tasto «Cerca ciò che ho scritto».
- **Porzioni.** (a) Porzione tipica per famiglia + 100 g per il resto [scelta]. (b) Chiedere i grammi prima del «+»: più sicuro ma toglie la forza principale dell'app (due tocchi). (c) Porzione unica per densità calorica: indovinare senza capire cosa si mangia.
- **Valori ambigui.** (a) Etichetta nel nome per le famiglie note + kcal per 100 g sulle righe uguali [scelta]. (b) Rigenerare il dizionario dall'esportazione (1,5 GB) per avere le categorie: più preciso ma richiede di riscaricare tutto e rifà la pulizia.
- **Acqua/giorno passato.** (a) Seguire il giorno aperto [scelta]: è ciò che l'utente crede di fare. (b) Nascondere le schede su un giorno passato: più semplice ma toglie la possibilità di recuperare un giorno.

## Scelte mie (da controllare)

- Soglie dei refusi: 4 lettere minimo, 1 errore fino a 7 lettere, 2 da 8; un testo che trova prodotti e il cui testo corretto ne trova meno di 3 volte tanti = non è un refuso («mozarella» 15 prodotti contro 1076 di «mozzarella» sì; «mila» 1296 contro 1570 di «mela» no).
- Il testo cercato resta dopo il «+» (si può aggiungere più di una voce dalla stessa lista) ma si seleziona al tocco; dopo «Aggiungi» nel pannello si svuota come oggi.
- Le righe «nome = marca» non si cancellano, scendono in fondo.
- Il peso iniziale si registra solo per chi fa l'onboarding da ora in poi: non si inventa uno storico a chi ha già un profilo.
- Due lettere per tutti i giorni (Lu Ma Me Gi Ve Sa Do), non solo per martedì e mercoledì.
- `validation.js`, `store.js` e `log.js` si toccano (il vincolo «non toccare» era del lavoro sul dizionario, non di questo): messaggio del sesso, `createProfile`, giorno nelle abitudini.

## Da decidere con te

- **Scanner con la fotocamera.** Richiede il permesso CAMERA nel manifest Android (oggi l'app non ne ha: cambia la scheda privacy) e, a seconda della via, una dipendenza. Vie: (1) l'API `BarcodeDetector` del WebView, nessuna dipendenza,
  ma non su ogni telefono (lo provo sull'emulatore); (2) il plugin ML Kit di Capacitor: affidabile ovunque, ma aggiunge una dipendenza, qualche MB all'APK e il tuo OK al download. Propongo di fare per ultimo la ricerca per codice e di decidere insieme la fotocamera.

## Da proteggere (i vantaggi del report)

Aggiunta in due tocchi con porzione e kcal già scritte; «Annulla» dopo ogni azione; ricerca istantanea (misura finale: mediana sotto 100 ms, prima 18 ms); voci curate sempre prima; accenti, apostrofi e plurali; gruppi con tipi (Latte, Yogurt, Pollo);
sinonimi regionali; Recenti, preferiti e «Copia da ieri»; calcoli e obiettivi mai sotto il metabolismo basale; backup controllato; dati solo sul telefono; temi chiaro e scuro. Ognuno ha già test o una prova nel browser; li ripeto alla fine.

## Test e verifica

- Logica pura con test che prima falliscono: `spelling`, `parseQuery`, `typicalPortion`/`saneServing`, `formLabel`, `createProfile`, `clearFixedErrors` (con un DOM finto o la sola logica), giorno nelle abitudini, `describeBackup`, formattatori, alias e voci nuove.
  I 29 refusi del report diventano una tabella di casi (query → voce attesa).
- Dati: il file ripassato resta coerente (`test/foods-it-data.test.js`), nessuna riga perde i valori; il ripasso è idempotente.
- Browser (375×812, chiaro e scuro): onboarding completo, ricerca di tutti gli esempi del report, «+» su prodotti senza porzione, giorno passato in Home e in Progressi, Invio nei grammi, alimento tuo, barre dei macro, striscia dei giorni.
- `npm run build:css` per ultimo e `node --test` intero.

## Risultato

Tutti i 18 punti del report sono stati affrontati. Unica funzione lasciata fuori per scelta: la **fotocamera** del codice a barre (resta la tua decisione, vedi «Da decidere con te»). Suite: 405 test, tutti verdi (erano 320). Dopo la prima stesura il dizionario è stato ripulito a mano dal proprietario (vedi «Pulizia a mano del dizionario», in fondo): i numeri qui sotto sono quelli del file ripulito, 75.483 prodotti.

| ID | Esito | Come l'ho verificato |
| --- | --- | --- |
| S1 | Fatto: «Forse cercavi «banana»?» con il tasto «Cerca «bananna»»; le marche vere («mulino», «barilla», «kinder», «esselunga», «granarolo», «mila») non si correggono | 27 refusi in tabella nei test; nel browser bananna, pomodorri, lasange, tiramissu, expresso, mozarella, parmiggiano, hamburgher, insalatta portano all'alimento giusto; biscoti, nutela e «petto di polo» funzionavano già |
| S2 | Fatto: di caffè, espresso, tè e cappuccino restano solo i preparati, con «(preparato)» nel nome (183 righe); le polveri si tolgono (nessuno mangia il caffè in polvere); il ripasso è idempotente | test della pipeline + ripasso del file vero su una copia |
| S3 | Fatto: il «+» propone una porzione per il 50,7% dei prodotti (prima il 17%): dichiarata 15,8%, tipica 33,8%, dichiarata assurda sostituita da quella tipica 1,0%; resta a 100 g il 49,3% (famiglie non riconosciute) | misura sul file vero + test di `portions.js` |
| S4 | Fatto in parte: le righe «nome = marca» scendono in fondo, kcal per 100 g sulle righe uguali. Restano in testa, per una ricerca che è solo la marca, le righe chiamate come la marca ma con la marca vuota o diversa («Barilla · 100 g · 359 kcal»): non si distinguono dal prodotto vero («Nutella» di Ferrero) senza indovinare; per quelle servono i chip delle marche | browser |
| S5 | Fatto: «una mela» (150 g), «100g di pasta» (100 g), «pasta 80 g», «2 uova» (2 × un uovo = 120 g); i numeri nei nomi («rigatoni no 24», «7up») e i codici a barre non sono quantità. Non riconosciute le unità a misura («un bicchiere di latte», «2 fette di pane») | test + browser |
| S6, S14, S15 | Fatto: la Home si apre in cima, il peso dell'onboarding è la prima pesata («72,5 kg · Oggi ✓»), l'errore di un campo sparisce appena il campo è giusto, «Scegli il sesso» | onboarding completo nel browser, chiaro e scuro |
| S7 | Fatto in parte: ricerca per codice scritto o incollato (EAN-8, UPC-A, EAN-13, GTIN-14; anche a gruppi o con trattini): prodotto trovato con il «+», «Il codice non è valido» se la cifra di controllo non torna, «Nessun prodotto con questo codice» altrimenti. Niente fotocamera | test + browser con codici del file e inventati |
| S8, S12 | Fatto: Big Mac (unica voce dei fast food: valori dalla tabella ufficiale, con la fonte nel commento), rughetta, chiara d'uovo, pasta fredda, french fries, carne trita, granoturco, the; il sinonimo trovato si mostra («Crema di nocciole e cacao · Nutella»); «supplì» non è più un alias dell'arancino | browser |
| S9 | Fatto: con un giorno passato aperto, acqua, integratori e peso di Progressi scrivono su quel giorno; striscia «Stai modificando…» con «Torna a oggi» anche in Progressi; il peso del profilo segue la pesata più recente | test + browser (ieri aperto da Progressi: «+250 ml», peso e spunta vanno su ieri, oggi non cambia) |
| S10, S11, S16, S18 | Fatto: alimento tuo che si apre pronto con messaggio e «Annulla»; il testo cercato si seleziona al tocco; righe a 62 px (44 px il bersaglio); Invio nei grammi aggiunge | browser |
| S13 | Fatto: barra e numero in rosso oltre l'obiettivo (anche per lettori di schermo, con `aria-valuetext`) | test + browser, chiaro e scuro |
| S17 | Fatto: virgola per tutti i decimali, «Prot. / Carb. / Gras.» (e per esteso in Impostazioni), «Lu Ma Me Gi Ve Sa Do», plurali del backup («1 giorno di diario · 1 peso…») | test + browser |

### Misure (Node sul PC di sviluppo; non su un telefono)

- File del dizionario (dopo la pulizia a mano): 4.770.596 byte (4,77 MB; 1,86 MB compresso; il report aveva 5,9 MB e 2,3 MB). 75.483 prodotti, 183 con «(preparato)». Indice costruito in 0,26 s (senza rete). Con la prima stesura, prima della pulizia a mano: 5,91 MB, 94.457 prodotti, mediana 24 ms.
- 40 ricerche (comuni, refusi, quantità, una lettera, due codici): curato mediana 2,2 ms; prodotti di marca mediana 21,9 ms, 90° percentile 49 ms, massimo 70 ms; insieme mediana 24 ms, massimo 73 ms. Le più lente sono le ricerche di una lettera («s» 73 ms con 28.877 prodotti). Report: 18 ms di mediana, 73 ms la più lenta, «a» 79 ms: nessun rallentamento (il tetto resta 100 ms).
- Percorso dei refusi: la prima volta costruisce il vocabolario, 220 ms (una volta sola per apertura, solo quando una ricerca non trova nulla, nel Worker; prima del conteggio più veloce delle parole erano 258 ms, appena sopra il tetto di 250); poi mediana 0,1 ms, massimo 42 ms su 12 refusi.
- Sul file ripulito: ricerche di marca mediana 17,7 ms (90° percentile 39, massimo 56), insieme mediana 20 ms, massimo 59 ms («s» 59 ms con 23.281 prodotti); prima correzione di un refuso 186 ms, poi 0,1 ms.
- Il ripasso del file vero: stesso file, 0 modifiche.

### Verifica nel browser (375×812, chiaro e scuro)

Tutti gli esempi della tabella: i refusi, le frasi, i caffè (solo preparati, nessuna polvere), le voci e i sinonimi nuovi, gli accenti («caffe'», «CAFFÈ», «pure», «baba»), le marche attaccate («pandistelle», «kitkat», «cocacola»), il primo avvio, il giorno passato in Home e in Progressi, i dettagli del pannello, le barre dei macro, la striscia dei giorni, il codice a barre, il riepilogo del backup al singolare. I vantaggi da proteggere: aggiunta in due tocchi con porzione e kcal, «Annulla» che toglie la voce, Recenti, voci curate prima, accenti e plurali; nessun errore nella console.

### Non fatto o rimandato

- **Fotocamera** per il codice a barre: serve il permesso CAMERA nel manifest di Android (e forse una dipendenza): tua decisione.
- **Unità a misura** nelle frasi («un bicchiere di latte», «2 fette di pane»): oggi cercano per parole e spesso non trovano nulla.
- **Misure su un telefono vero**: non fatte (servono il telefono e te). La prima correzione di un refuso, che sul PC costa ~0,2 s, su un telefono di fascia media può costare di più (una volta sola, nel Worker).
- Scrivendo un codice di 13 cifre, a 8 e a 12 cifre (anche quelle sono lunghezze valide) può comparire per un attimo «Il codice non è valido» prima che il codice sia finito; incollandolo no.
- Il percorso «prodotti non disponibili» del codice a barre (dizionario che non si carica) è provato dai test ma non nel browser: il pannello non può far fallire il file da 6 MB.

### Pulizia a mano del dizionario (27/11, pomeriggio)

Il proprietario ha ripulito il dizionario con uno script Python (anomalie, nomi in francese o tedesco, prodotti simili o doppi, acque: senza calorie e già contate nell'acqua giornaliera). Il suo file partiva dall'originale e aveva perso l'ordine (ordinato per codice a barre): la ricerca mostrava prima i prodotti meno noti (Nutella al posto 9.147, nessun prodotto italiano nei primi 1.000), le etichette dei caffè non c'erano e il rapporto non tornava. Le sue scelte sono state tenute tutte, applicate al file con l'ordine di rilevanza:

- Si sono tenute le righe del mio file con un codice presente nel suo (75.582), nel mio ordine. Le 307 righe che solo il suo file aveva (doppioni e nomi stranieri che la pipeline toglie) non sono state rimesse.
- Nuova regola della pipeline (`tidyRows`): le polveri di caffè, espresso, tè e cappuccino si tolgono (99 righe), anche se già etichettate «(in polvere)»; ai preparati resta «(preparato)». L'ordine non cambia più (`preparedFirst` non serve).
- Il ripasso conta come «curate» le righe che mancano rispetto al rapporto (`meta.tidy.curated` = 18.875) e `counts.tidied` le include: il rapporto resta coerente anche dopo una pulizia a mano. Chi rifà la pulizia deve togliere righe senza cambiare l'ordine e poi lanciare `npm run build:dictionary -- src/data/foods-it.tsv`.
- Di Coca-Cola, pasta Barilla («Spaghetti No 5») e simili restano altri codici dello stesso prodotto: sparisce solo la confezione con un altro codice, e la ricerca per quel codice dice «Nessun prodotto con questo codice».
- Restano i crudi (farine, pasta e riso secchi, carni): il proprietario li giudica discutibili finché non ci sono le ricette; non sono stati tolti.
- Test cambiati: i prodotti simbolo usano i codici rimasti, il test del caffè guarda solo i preparati, il rapporto conta anche polveri e righe curate, e ci sono prove nuove per le polveri e per le righe curate.

### Righe sospette e acqua (27/11, sera)

Su richiesta del proprietario («elimina le righe sospette e quella dell'acqua; i crudi restano, per la futura funzione ricette»):

- **Righe sospette del caffè e del tè.** La pipeline (`formLabel`, `isOddName`) ora toglie anche: le polveri il cui nome dice già la forma («Caffè solubile», «macinato per moka», «in cialde», «capsule», «istantaneo», «liquido» da 423 kcal) quando le kcal sono quelle di una polvere (250-480 per 100 g); i tè in polvere scritti «The», «Thè», «Thé» (solo con una parola da tè e le kcal di una polvere: «The Protein Deal» o «The Black liquorice» restano, il tè freddo zuccherato da 33 kcal resta); le righe che si chiamano solo «Caffè», «Espresso», «Tè» o «Cappuccino» con valori impossibili per una bevanda («Caffè» Maglio 583 kcal, «Espresso» Loacker 502, «Cappuccino» 211 e 245, «Espresso» Nescafé 67). Sul file: 47 polveri e 5 righe dai valori impossibili, 52 in tutto, ora 75.431 prodotti. Il rapporto le conta (`meta.tidy.powders` 146, `meta.tidy.odd` 5).
- **Acqua.** Tolta dal dizionario curato la voce «Acqua» (0 kcal; alias «acqua naturale» e «acqua frizzante»): l'acqua si conta già nella scheda Acqua. Resta l'acqua tonica (zuccherata). L'id `acqua` è nella lista di test degli id tolti apposta (`REMOVED_ON_PURPOSE`): le voci già nei diari non cambiano (sono copie), spariscono solo dai Recenti.
- **Crudi.** Restano (farine, pasta e riso secchi, carni): da riconsiderare con le ricette.
- Restano tre righe dubbie che non si distinguono con una regola («Caffè Zero» 96 kcal, «Caffè Arabica 100%» 117 kcal, «Te verde Morocco» con 18 g di proteine).

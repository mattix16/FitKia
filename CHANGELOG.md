# Changelog

Le versioni seguono [Semantic Versioning](https://semver.org/lang/it/). La versione dell'app è `"version"` di `package.json`; app, `versionName` Android, `VERSION` in `sw.js`, README e questo file la ripetono, e un test controlla che coincidano.

## 2.0.0 · 2 gennaio 2027

Più calma da guardare, più attenta ai numeri, più difficile perdere i dati. I diari e i backup della 1.0, della 1.1 e della 1.2 si aprono senza perdere niente.

### Novità
- **La fiamma cambia colore con i giorni di fila**: ambra dal primo giorno, albicocca a 3, corallo a 7, miele a 14, zaffiro a 30, lavanda a 60, giada a 100. Finché non registri il primo pasto resta del suo colore, in trasparenza; un giorno salvato dal Recupero è di ghiaccio. Toccandola si vedono il prossimo colore, le tappe e un calendario con i colori che la fiamma ha avuto. Il badge si può nascondere in Impostazioni.
- **Ripristino con anteprima**: prima di toccare i tuoi dati l'app mostra che cosa c'è nel file, accanto a quello che hai già. Poi scegli **Unisci** (aggiunge solo quello che manca) o **Sostituisci**. «Annulla» vale per tutti e due. Su un telefono nuovo si ripristina dalla prima schermata.
- **PDF per il nutrizionista riscritto**: in cima le kcal medie, i giorni nel target, il peso e le proteine; poi medie con la copertura dei dati, misure, attività e una riga per settimana. I giorni vengono dopo.
- **«Segnala errore su questo alimento»**: prepara un testo con nome, marca, codice e valori, da copiare e incollare dove vuoi. L'app non invia nulla.
- **«Già usati» in cima alla ricerca**, con la porzione dell'ultima volta. Quando il nome non lo chiarisce, la riga dice se il peso è a crudo o da cotto.
- **Versione nuova quando vuoi tu**: in Home compare «Aggiorna ora»; altrimenti arriva da sola quando riapri l'app.
- **«Cambia» in Attività** apre un foglio rapido che mostra l'effetto in numeri («1.910 + 270 = 2.180 kcal») senza uscire dalla Home.

### Aspetto
- **Palette nuova, chiara e scura**: uno sfondo neutro appena caldo di giorno, grafite a strati di notte. Niente bianco puro su nero, niente aloni: anche il «+» al centro ha perso il suo.
- **Tre stati senza allarmi**: blu mentre sali, verde salvia nel target, terracotta oltre, sempre con un segno accanto. Il rosso resta solo a errori ed eliminazioni.
- **Testi più gentili**: «5 in più» invece di «5 di troppo», e ogni errore dice come andare avanti.
- **Home più ordinata in fondo**: attività, umore e note stanno in «Il resto della giornata». In Attività si tocca tutta la riga; «Com'è andata oggi?» tiene insieme umore, nota e riepilogo.
- **Testo grande**: fino alla misura più grande, da 360 px in su e anche con un carattere di sistema più largo, niente esce dallo schermo e nessun numero si stacca dalla sua unità.
- **Movimenti brevi e senza rimbalzi** (tra 150 e 250 ms; l'accensione della fiamma, una volta al giorno, dura meno di un secondo). Chi chiede al telefono di ridurli non ne vede nessuno.

### Modifiche
- **Primo avvio più corto**: prima la promessa (gratis, senza account, senza pubblicità, offline), poi le domande.
- **Promemoria del backup** dopo 30 giorni, o il giorno di un traguardo della serie. «Più tardi» lo rimanda di una settimana.
- **Impostazioni › Backup** dice anche se il browser protegge i dati dalla pulizia automatica.
- **Scanner**: se la fotocamera non va, il cursore è già nella ricerca per scrivere il codice a mano.
- **Ricerca più veloce**: su un telefono lento le lettere non aspettano più l'elenco.

### Correzioni
- **Fabbisogno adattivo**: un giorno lasciato a metà (sotto il 60% del metabolismo basale) non abbassa più la stima. Impostazioni dice quanti giorni ha escluso.
- **Riepilogo del giorno**: nessun complimento su fibre, sale, saturi e zuccheri se qualche alimento non riporta il valore; sotto si legge «4 su 5 alimenti».
- **Medie dei macro**: una voce «Solo calorie» senza macro non conta più come zero.
- **Virgole e punti**: «72,5» e «1.200» si leggono giusti in ogni campo, anche con il browser in inglese. Le migliaia hanno sempre il punto, anche nei grammi.
- **Salvataggi falliti**: l'avviso resta acceso finché il diario non è davvero salvato, e ogni salvataggio successivo ci riprova.
- **Due finestre aperte**: ognuna vede subito ciò che scrive l'altra, invece di sovrascriverlo.
- **Backup sempre ripristinabili**: il file pesa circa il 40% in meno, il limite passa da 8 a 16 MB, un nome troppo lungo si accorcia invece di bloccare tutto, le date inesistenti (31 febbraio) si rifiutano.
- **«Annulla» dopo un ripristino** fatto appena aperta l'app rimette anche le foto delle etichette.
- **Mai una pagina bianca**: se un file non arriva compare un aiuto con «Ricarica», e l'app installata non mescola più file vecchi e nuovi.
- **CSV**: un giorno senza alimenti ha celle vuote, non «0 kcal».
- **Ricerca ferma sotto il dito**: il foglio non cambia più altezza mentre arrivano i prodotti di marca, e un tocco vale per la riga che stavi toccando. In Safari e Firefox le righe non saltano più mentre scorri i risultati, nemmeno con il testo grande.
- **Ricerca che non trova niente**: un tocco su «Crea un alimento tuo» mentre finisci di scrivere apre sempre il modulo, con il nome appena scritto. Un refuso si corregge senza dire prima «Nessun risultato».
- **Il primo tocco vale sempre**: «Salva» e l'umore rispondono anche se hai appena finito di scrivere in un campo, e una pagina prende i tocchi appena si apre.
- **Impostazioni**: quello che stai scrivendo non si cancella più da solo se intanto la pagina si aggiorna.
- **Ripristino**: chiudere un file e aprirne subito un altro non fa più perdere la scelta. «Annulla» resta per tutto il suo tempo, anche se prima c'era un altro messaggio.
- **Da tastiera e con un lettore di schermo**: il fuoco resta dove sei quando una lista si ridisegna, una riga si toglie o una finestra si chiude. Prima si ripartiva dall'inizio della pagina.
- **Foto dei progressi in Safari, navigazione privata**: ora si salvano.
- **Finestre aperte con un tocco**: su iPhone non compare più un contorno blu sul primo pulsante, e «Integratori» non apre da sola la tastiera.

### Sicurezza e privacy
- **Content-Security-Policy** nella pagina e nell'informativa: solo codice di Fitkia, nessuna connessione verso altri siti. Le prove nel browser controllano che non ne parta nessuna.
- **CSV protetto dalle formule** anche con uno spazio o un carattere insolito davanti.
- **Informativa aggiornata**: spiega le segnalazioni e i collegamenti esterni, e segue il tema e il testo scelti nell'app.

### Sotto il cofano
- `test/upgrade1x.test.js` apre dati scritti dal codice vero delle versioni 1.0, 1.1 e 1.2. I contrasti dei colori, le durate dei movimenti e il tono dei testi hanno i loro test.
- Un solo posto per scrivere e leggere i numeri (`numbers.js`), per le fasce della serie (`STREAK_TIERS`) e per i colori (`input.css`).
- Lo schema dei dati resta 5. `versionCode` 4; il service worker porta la versione dell'app.
- Le prove nel browser girano con tre motori: Chromium, WebKit (quello di Safari) e Firefox.
- Strumenti di sviluppo aggiornati (`cross-spawn`, `tar`, `minimatch`, Capacitor CLI 8.7.1). Non fanno parte dell'app.

## 1.2.0 · 22 dicembre 2026

Obiettivi più tuoi, una serie di giorni registrati, misure, attività e foto. Tutto resta sul dispositivo, senza account.

### Novità
- **Obiettivo di kcal scritto a mano** (Impostazioni › Obiettivo): si leggono insieme il valore calcolato e il tuo; sotto il metabolismo basale non si salva. Scrivendolo si spegne il fabbisogno adattivo, «Torna al calcolato» toglie il tuo valore (l'adattivo si riaccende a parte).
- **Macro personalizzati** (Impostazioni › Macro): in percentuale o in grammi, con tre preset e «Ripristina default Fitkia».
- **Serie di giorni registrati**, con fiamma, record, traguardi e Recuperi: un Recupero (uno ogni 7 giorni registrati di fila, al massimo uno in riserva) copre da solo un giorno saltato. Si ricava dal diario che c'è già.
- **Nutrienti di ogni pasto**: toccando le kcal di un pasto si aprono proteine, carboidrati, grassi, fibre, saturi, sale e zuccheri. Un valore mancante resta «—».
- **Riepilogo del giorno** «Bene / Da migliorare», dalle 18 e sui giorni passati, solo con i dati che ci sono.
- **Fonte dei valori** accanto a «Copia e correggi»: Open Food Facts, CREA, PAT / Regionale, Curato Fitkia o tuo.
- **Misure del corpo**: vita, fianchi e braccio accanto al peso, con il loro grafico.
- **Attività**: kcal bruciate scritte a mano. Non cambiano l'obiettivo finché non lo chiedi tu.
- **Pasti di domani**: si pianificano senza entrare nel diario, e contano solo quando li confermi.
- **Foto dei progressi**: solo su questo dispositivo, con confronto «Prima / Dopo». Non entrano nel backup: hanno un'esportazione a parte.
- **Spazio usato** in Impostazioni › Backup e ripristino.
- **Nutri-Score, solo testo**: il voto di Open Food Facts, da A a E, su quasi 50.000 prodotti di marca (due su tre nel dizionario). Dove manca non compare nulla: Fitkia non lo calcola e non lo stima.

### Modifiche
- **Anello delle kcal a tre stati**: sotto l'85%, in target (85-105%), oltre. Sotto, i pallini della settimana.
- **Foto delle etichette in IndexedDB**: quelle già salvate si spostano da sole e si cancellano dal vecchio posto solo dopo la verifica. Restano nel backup.
- **Finestre**: si chiudono tutte con un tocco fuori, `Esc` e «indietro».
- **Aree di tocco** di almeno 44 px per chip, selettori e pulsanti piccoli.
- **Dati**: schema 5. I dati e i backup della 1.0 e della 1.1 si leggono come prima; CSV e PDF hanno in più misure e attività.

## 1.1.0 · 11 dicembre 2026

Versione che mette al sicuro il diario e segue i consigli della review del 10 dicembre.

### Novità
- **Backup automatico ogni settimana** (app Android, si accende in Impostazioni › Backup e ripristino): una volta a settimana l'app salva un file di backup in **Documenti/Fitkia** sul telefono e tiene gli ultimi 4. I file restano anche se disinstalli l'app o cancelli i dati, non escono dal telefono e si ripristinano dall'elenco con un tocco (con la stessa conferma del ripristino da file). Se un backup non riesce lo dice e riprova alla prossima apertura. Fino ad Android 10 la prima volta chiede il permesso della memoria.
- **«Annulla» dopo un ripristino**: prima di sostituire i dati l'app ne tiene una copia, e per 15 secondi «Annulla» li rimette com'erano.
- **Fabbisogno adattivo** (Impostazioni › Obiettivo, facoltativo): ogni settimana l'app ricalcola quante kcal consumi davvero dal diario e dal peso delle ultime 3 settimane, e aggiorna l'obiettivo. Servono 14 giorni registrati e 3 pesate in almeno 2 settimane; un aggiornamento sposta il fabbisogno di al massimo 250 kcal e l'obiettivo non scende mai sotto il metabolismo basale. Anche spento, quando i dati bastano, dice quanto risulta dal diario.
- **Ricerca senza risultati**: oltre a «Crea come alimento tuo» ci sono **«Solo calorie»** (con il nome cercato già scritto) e, nell'app, **«Scansiona il codice»**.
- **Progressi vuoto**: al posto del grafico muto, una frase che dice cosa fare e il pulsante «Registra i pasti di oggi».
- **Colore rosa**: in Impostazioni › Aspetto › Colore si sceglie tra Azzurro (quello di sempre) e **Rosa**. Cambia accento, pulsanti, anelli, sfondo e grigi (presi verso il rosa), nel tema chiaro e nello scuro, anche con il contrasto alto; i colori di proteine, carboidrati, grassi e acqua restano gli stessi, così i grafici si leggono uguali. Come il tema, vale solo su questo dispositivo e non entra nel backup.
- **Nuova barra in basso: Home · Diario · Aggiungi · Ricette · Progressi.** Il **Diario** mostra cosa hai mangiato giorno per giorno (kcal sull'obiettivo, pasti, umore e nota; un tocco apre il giorno in Home).
- **Pagina Ricette**: ricette, pasti salvati e alimenti tuoi in un posto solo, divisi in gruppi, con ricerca (anche tra gli ingredienti) e filtri. Ogni scheda dice kcal, proteine, carboidrati e grassi (con la barra della ripartizione) e, quando si conoscono, fibre, grassi saturi, sale e zuccheri, per la porzione della ricetta, per il pasto intero o per 100 g / 100 ml. Da qui si creano ricette e alimenti nuovi, si modificano e si aggiungono a oggi.
- **Circa 400 piatti comuni senza marchio in più** (o con valori nuovi: in tutto circa 500 piatti italiani), per quando mangi al ristorante, in pizzeria, al bar o da parenti e non c'è un'etichetta: antipasti, primi, zuppe, secondi di carne e pesce, contorni, pizze e focacce, street food, panini, colazioni, dolci, regione per regione (bagna cauda, cassoeula, canederli, risi e bisi, tortelli di zucca, passatelli, cacciucco, trippa alla romana, arrosticini, pizza fritta, sartù, tiella, panelle, sfincione, culurgiones, seadas…). 70 hanno i valori **misurati dal CREA** (Tabelle di composizione degli alimenti: carbonara, amatriciana, lasagne, parmigiana, pizza margherita…), gli altri sono **calcolati da una ricetta tipica** con gli ingredienti del dizionario (scritta nel codice, in `src/data/dishes.js` e `src/data/dishesItaly.js`; 15 ingredienti che mancavano, come semola, lardo, savoiardi, trippa e stoccafisso, hanno i valori CREA). Il pannello dice quale delle due. I primi hanno «1 piatto» (di casa) e «1 piatto al ristorante», le pizze la pizza intera e la fetta. Stanno tra gli «Alimenti comuni», sopra i prodotti di marca.
- **Piatti e prodotti tradizionali regione per regione** (dall'elenco dei Prodotti Agroalimentari Tradizionali): 75 piatti nuovi calcolati da ricette tipiche (panissa, polenta taragna, casoncelli, cjalsons, gnudi, pisarei e fasò, maccu di fave, bombette, falsomagro, fiori di zucca fritti, frisella, krumiri, gubana, pardulas…) e 8 alimenti con i valori CREA (pecorino stagionato, pecorino siciliano, soppressata, ciccioli, cardi, fiori di zucca, fave secche, grano saraceno); circa 180 nomi tradizionali (prosciutto di Parma, salame Felino, radicchio di Treviso, cappelletti, brodetto…) trovano la voce che c'era già.
- **«Un piatto di carbonara», «2 fette di pizza»**: si può scrivere così; il contenitore non entra nella ricerca e sceglie la porzione (2 fette, non 2 pizze).
- **Codice non trovato → alimento tuo**: un codice letto con la fotocamera che non è nel dizionario apre subito «Nuovo alimento tuo» con il codice già scritto e l'invito a copiare i valori (e fotografare) l'etichetta; la volta dopo lo stesso codice trova il tuo alimento. Un codice scritto a mano resta nell'elenco (potrebbe avere una cifra sbagliata).
- **Scansione in serie**: dopo aver aggiunto un prodotto letto compare «Scansiona il prossimo prodotto»; da lì, a ogni prodotto aggiunto, la fotocamera si riapre da sola con il conto dei prodotti, l'«Annulla» dell'ultimo e «Fine».
- **Solo calorie**: nel foglio alimenti si registrano kcal (e, se vuoi, proteine, carboidrati e grassi) senza cercare un alimento, per il panino al bar o la cena fuori. Nel pasto la voce dice «solo kcal» e un tocco la riapre per correggerla.
- **Da un altro giorno**: copia nel pasto aperto un pasto di un giorno passato (i giorni recenti che ce l'hanno, oppure una data a scelta), anche da un pasto diverso (gli avanzi del pranzo a cena).
- **Copia su oggi**: aprendo un giorno passato, un tocco copia tutti i suoi pasti su oggi, con «Annulla».
- **Più usati**: accanto ai Recenti (ultimi 30 giorni, prima il pasto aperto) una scheda con gli alimenti registrati più volte negli ultimi 90 giorni, in qualsiasi pasto, con il «+» per aggiungerli in un tocco.

### Modifiche
- **Grafici di Progressi più leggibili e da toccare.** Calorie: tocca (o scorri col dito) una colonna e sopra il grafico leggi le kcal di quel giorno e quanto sei sopra o sotto l'obiettivo; senza un giorno scelto vedi la media. Una fascia chiara segna il target (85%-105% dell'obiettivo), le colonne sono più larghe e hanno tre colori (nel target, sotto, sopra) spiegati da una legenda; un giorno molto sopra l'obiettivo non esce più dal grafico; nel mese i giorni 1, 8, 15, 22 e 29 sono scritti sotto. Macro: media al giorno con la barra sull'obiettivo e la differenza col periodo prima. Peso: il dito sceglie la pesata più vicina anche trascinando, un'etichetta sopra il punto dice data e kg, sotto la linea c'è una sfumatura e sotto il grafico le date di inizio e fine. Tutto segue tema chiaro e scuro; con la tastiera le frecce passano da un giorno all'altro e chi usa un lettore di schermo sente ogni giorno a parole.
- **Barra in basso ridisegnata** nello stile delle schede dell'app (superficie, bordo sottile, angoli ampi) al posto del vetro: la voce attiva ha la pillola tinta dietro l'icona, come i quadratini colorati delle schede, e il pulsante Aggiungi sta al centro, pieno nel colore delle azioni.
- **Più spazio nelle pagine diverse dalla Home**: titolo con una riga che dice a cosa serve la pagina, più distanza tra le schede e tra i campi delle Impostazioni, righe delle statistiche separate da una linea sottile.
- **Bevande in ml**: un alimento tuo può avere i valori **per 100 ml** invece che per 100 g (scelta «100 g · da mangiare» / «100 ml · da bere» nel modulo), con la porzione in ml, ad esempio «1 shaker» = 300 ml; kcal e macro si calcolano sui ml. Anche le bevande del dizionario (latte e bevande vegetali, succhi, bibite, caffè, birra e vino...) e i prodotti di marca riconosciuti come bevande si leggono in ml. Diario, elenco del pasto, ricette, pasti salvati, esportazione (CSV con le colonne «Quantità» e «Unità», PDF) e backup scrivono l'unità giusta; i dati già salvati restano in grammi, senza conversioni.
- **Porzioni più chiare**: ogni quantità mostra la sua unità (g o ml) e, per un alimento con porzioni, una riga «3 × fetta (9 g)» con − e + cambia il numero di porzioni (anche mezza) senza fare il conto dei grammi; una quantità scritta a mano si legge come «circa 1,3 × …».
- **Zuccheri, grassi saturi, sale e fibre per i prodotti di marca**: il dizionario grande ora li ha per 100 g, presi dall'etichetta su Open Food Facts (esportazione dell'8/12/2026): zuccheri e saturi per il 98% dei 75.282 prodotti, sale per l'88%, fibre per il 49%. Compaiono sotto l'anteprima dell'alimento, nei «Dettagli» della Home e nelle statistiche. Nomi, kcal e macro non cambiano; un valore che non torna con i macro, o uno zero messo per «non lo so», resta «—».
- **Progressi più corta**: solo statistiche e peso. «Ultimi 7 giorni» lascia il posto al Diario; acqua e integratori si segnano dalla Home, nelle loro finestre.
- **Impostazioni a elenco**, dall'icona in alto nella Home: tre gruppi di righe con il valore attuale, ogni riga apre la sua sezione.
- **Note del giorno in una finestra**: in Home resta una riga sola, «Com'è andata oggi?», con l'umore e l'inizio della nota; toccandola si apre la finestra con umore e nota. Le emoji dell'umore diventano 5 volti disegnati nello stile delle altre icone, con la tinta della palette (seguono tema chiaro e scuro).
- **Lettura del codice a barre più facile**: la fotocamera analizza le immagini in 1920×1080 invece di 1280×720 e parte già a zoom 2×, così il codice si legge da 15-20 cm dove la messa a fuoco funziona; durante la lettura si sceglie lo zoom (1×, 2×, 3×) e si accende la torcia, e dopo qualche secondo senza lettura compare un consiglio.
- **Ricerca alimenti più ordinata**: l'elenco ha le sezioni «I tuoi alimenti», «Alimenti comuni» e «Prodotti di marca»; la marca va sulla seconda riga (non si taglia più); i doppioni di marca (stesso nome, stessa marca, kcal entro il 5%) restano una riga sola; i chip delle marche contano solo i prodotti con le parole cercate nel nome.
- **Risultati più pertinenti**: singolare e plurale contano, ma la stessa radice non basta più («pizza» non trova il pizzo, «pesca» non trova il pesce spada, «pasta» non trova «pastorizzato»); le mele vengono prima delle melanzane; scrivendo a metà vince la parola più comune («yog» → yogurt); gli alimenti e i prodotti registrati di recente vengono per primi.
- **Dati dei prodotti più puliti**: tolti 51 prodotti dai valori sospetti (una «Coca cola» da 5 kcal, vini da 660 kcal, «Fette biscottate» da 35 kcal); lo stesso prodotto scritto con marche diverse («Nutella · Nutella» accanto a «Nutella · Ferrero») esce una volta sola cercando per nome, ma si trova ancora con il codice a barre (93 righe).
- **Controllo a tappeto dei dati dei prodotti** (`npm run audit:dataset`): 26 controlli su tutti i 75 mila prodotti e sul dizionario curato, con un rapporto e un elenco da approvare. Tolti 90 doppioni con il nome scritto in un altro modo («Fior di frutta» e «Fiordifrutta», «Pan grattato» e «Pangrattato») e ripuliti 74 nomi dalla confezione o dalla marca ripetuta in coda («Birra Moretti Bottiglia ML», «Burger gusto pollo - Valsoia - Valsoia»). Le correzioni approvate a mano stanno in `scripts/data/dictionary-overrides.tsv` e restano anche rigenerando il dizionario. Con le correzioni approvate il 9/12: tolti 248 prodotti dai valori impossibili (un «Sale» da 397 kcal, «Banane» da 487 kcal che sono chips, zeri sospetti, nomi inglesi doppioni di quelli italiani), nascosti dalla ricerca 1.947 doppioni e righe dalle kcal lontane (si trovano ancora con il codice a barre), 468 porzioni da «100 g» assurde azzerate, 192 prodotti con la marca scritta male corretti e 73 nomi ripuliti.
- **Fibre, grassi saturi, sale e zuccheri per 186 alimenti comuni** (latte, yogurt, formaggi, pane, pasta, cereali, frutta, frutta secca, salumi, dolci…), che finora non li avevano: sono la mediana di almeno 5 prodotti con lo stesso nome e kcal vicine (`npm run build:curated-extended`). Ora le statistiche dei nutrienti contano anche quello che mangi di più; i piatti fatti con questi alimenti li prendono quando li conoscono tutti gli ingredienti.
- **Altri dati ripuliti** (controllo del 10/12): 112 nomi in inglese, tagliati o sporchi riscritti in italiano («Pesto with Pistachios» → «Pesto al pistacchio»), 88 doppioni nascosti dalla ricerca (restano per il codice a barre), 11 sinonimi del dizionario curato che portavano alla voce sbagliata («fiorentina», «tagliata», «friarielli»…); aperitivi, bitter, spritz, spumanti e birre analcoliche si misurano in ml.
- **Più bevande in ml**: kefir, nettari, spremute, latte di marca, bibite zero, energy drink e bevande alla frutta hanno la porzione «1 bicchiere» (200).
- **Codici da negozio**: i codici a barre a circolazione interna (EAN-13 che cominciano con 2) non trovano più un prodotto con la scansione, perché lo stesso numero è un altro prodotto in un altro negozio; quei prodotti si trovano per nome.
- **Porzioni scritte in un modo solo**: la porzione tipica dei prodotti di marca si chiama «1 porzione», come quella della confezione e quella degli alimenti comuni (prima «Porzione tipica»).
- **Nuova icona dell'app** (anello e stella su fondo chiaro): icone della PWA in `assets/` con `purpose: "any maskable"`, favicon e icona per iPhone; icone launcher di Android rigenerate dalla stessa immagine.

### Accessibilità
- **Anelli più visibili nei temi chiari**: il pulsante o la scheda selezionata e il contorno del campo attivo usano il colore scuro dell'accento (almeno 3:1 sullo sfondo; prima 2,5:1 nell'azzurro e 2,7:1 nel rosa).
- **Testo tenue più leggibile**: «kcal per 100 g», «non indicati» e gli altri testi in grigio chiaro arrivano a 4,5:1 in tutti e quattro i temi.

### Sotto il cofano
- **Controllo automatico a ogni pull request** (GitHub Actions, `.github/workflows/test.yml`): test unitari, `app.css` aggiornato e prova end-to-end nel browser.
- **Test dei contrasti** (`test/contrast.test.js`, citato da `input.css` ma finora mancante): calcola i contrasti di testi, pulsanti e anelli in azzurro e rosa, chiaro e scuro, anche con il contrasto alto, e controlla che le due copie del tema scuro coincidano.
- `file_paths.xml` dà al FileProvider solo la cache (prima tutta la memoria esterna); tolto `scripts/build-dictionary.mjs.orig`.
- versionCode 2. Service worker `v47`: chi usa la PWA riceve tutto al prossimo avvio.
- `npm run build:dictionary` controlla anche i valori sospetti (confrontando ogni prodotto con quelli dallo stesso nome) e nasconde i quasi-doppioni tra marche (flag `d` nel file); con `--report file.tsv` scrive l'elenco completo di ciò che toglie o nasconde.
- `test/search-quality.test.js` misura la ricerca: 68 ricerche tipiche, l'alimento atteso deve stare nei primi 3 risultati per almeno 9 su 10.

## 1.0.0 · 7 dicembre 2026

Prima versione stabile: fine della beta.

### Novità
- **Foto dell'etichetta** negli alimenti tuoi: si scatta o si sceglie dalla galleria nel modulo «Alimento tuo», resta sul telefono (ridotta) e si rivede con «Modifica». Entra nel backup.
- **Statistiche della settimana e del mese** in Progressi, con il confronto con il periodo prima.
- **Obiettivi dei nutrienti** attivi di default (fibre ≥ 25 g, sale ≤ 5 g, grassi saturi < 10% e zuccheri < 15% delle kcal), modificabili o spenti in Impostazioni.
- **Pasti salvati e alimenti tuoi più completi**: preferiti da rinominare e correggere, alimenti tuoi modificabili con porzione e codice a barre, «Copia e correggi» dai prodotti del dizionario, fino a 200 alimenti tuoi.
- **Note e umore del giorno** in Home; **esportazione del diario** in PDF e CSV per il nutrizionista.
- **Aspetto e accessibilità**: tema automatico, chiaro o scuro; testo normale, grande o molto grande; contrasto alto.
- **Promemoria** di pasti e acqua con notifiche locali (app Android).
- **Codice a barre** con la fotocamera (app Android, senza rete) o scritto nella ricerca.
- Dizionario grande ripulito: marche unificate, nomi senza peso, forme di legumi e cereali.
- Pronta per il Play Store: informativa sulla privacy (`privacy.html`), «Elimina tutti i dati» che cancella anche le copie dei backup.

### Sotto il cofano
- La prova end-to-end nel browser (`npm run e2e`) è riscritta sull'interfaccia attuale e non ha più bisogno di un server: 41 controlli, dall'onboarding al ripristino del backup.
- Service worker `v31`: chi usa la PWA riceve tutto al prossimo avvio.

### Da sapere
- L'APK non è ancora stato provato su un telefono vero: la lista delle prove è nella cartella del progetto (`test-telefono/prova-apk.md`).
- Non è pubblicata sul Play Store.

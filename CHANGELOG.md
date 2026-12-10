# Changelog

Le versioni seguono [Semantic Versioning](https://semver.org/lang/it/). La versione dell'app è `"version"` di `package.json` e `versionName` in `android/app/build.gradle` (devono coincidere: un test lo controlla); la PWA si aggiorna quando cambia `VERSION` in `sw.js`.

## Non ancora rilasciato

### Novità
- **Nuova barra in basso: Home · Diario · Aggiungi · Ricette · Progressi.** Il **Diario** mostra cosa hai mangiato giorno per giorno (kcal sull'obiettivo, pasti, umore e nota; un tocco apre il giorno in Home).
- **Pagina Ricette**: ricette, pasti salvati e alimenti tuoi in un posto solo, divisi in gruppi, con ricerca (anche tra gli ingredienti) e filtri. Ogni scheda dice kcal, proteine, carboidrati e grassi (con la barra della ripartizione) e, quando si conoscono, fibre, grassi saturi, sale e zuccheri, per la porzione della ricetta, per il pasto intero o per 100 g / 100 ml. Da qui si creano ricette e alimenti nuovi, si modificano e si aggiungono a oggi.
- **Circa 400 piatti comuni senza marchio in più** (o con valori nuovi: in tutto circa 500 piatti italiani), per quando mangi al ristorante, in pizzeria, al bar o da parenti e non c'è un'etichetta: antipasti, primi, zuppe, secondi di carne e pesce, contorni, pizze e focacce, street food, panini, colazioni, dolci, regione per regione (bagna cauda, cassoeula, canederli, risi e bisi, tortelli di zucca, passatelli, cacciucco, trippa alla romana, arrosticini, pizza fritta, sartù, tiella, panelle, sfincione, culurgiones, seadas…). 70 hanno i valori **misurati dal CREA** (Tabelle di composizione degli alimenti: carbonara, amatriciana, lasagne, parmigiana, pizza margherita…), gli altri sono **calcolati da una ricetta tipica** con gli ingredienti del dizionario (scritta nel codice, in `src/data/dishes.js` e `src/data/dishesItaly.js`; 15 ingredienti che mancavano, come semola, lardo, savoiardi, trippa e stoccafisso, hanno i valori CREA). Il pannello dice quale delle due. I primi hanno «1 piatto» (di casa) e «1 piatto al ristorante», le pizze la pizza intera e la fetta. Stanno tra gli «Alimenti comuni», sopra i prodotti di marca.
- **«Un piatto di carbonara», «2 fette di pizza»**: si può scrivere così; il contenitore non entra nella ricerca e sceglie la porzione (2 fette, non 2 pizze).
- **Codice non trovato → alimento tuo**: un codice letto con la fotocamera che non è nel dizionario apre subito «Nuovo alimento tuo» con il codice già scritto e l'invito a copiare i valori (e fotografare) l'etichetta; la volta dopo lo stesso codice trova il tuo alimento. Un codice scritto a mano resta nell'elenco (potrebbe avere una cifra sbagliata).
- **Scansione in serie**: dopo aver aggiunto un prodotto letto compare «Scansiona il prossimo prodotto»; da lì, a ogni prodotto aggiunto, la fotocamera si riapre da sola con il conto dei prodotti, l'«Annulla» dell'ultimo e «Fine».
- **Solo calorie**: nel foglio alimenti si registrano kcal (e, se vuoi, proteine, carboidrati e grassi) senza cercare un alimento, per il panino al bar o la cena fuori. Nel pasto la voce dice «solo kcal» e un tocco la riapre per correggerla.
- **Da un altro giorno**: copia nel pasto aperto un pasto di un giorno passato (i giorni recenti che ce l'hanno, oppure una data a scelta), anche da un pasto diverso (gli avanzi del pranzo a cena).
- **Copia su oggi**: aprendo un giorno passato, un tocco copia tutti i suoi pasti su oggi, con «Annulla».
- **Più usati**: accanto ai Recenti (ultimi 30 giorni, prima il pasto aperto) una scheda con gli alimenti registrati più volte negli ultimi 90 giorni, in qualsiasi pasto, con il «+» per aggiungerli in un tocco.

### Modifiche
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

### Sotto il cofano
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

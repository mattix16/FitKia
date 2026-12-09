# Changelog

Le versioni seguono [Semantic Versioning](https://semver.org/lang/it/). La versione dell'app è `"version"` di `package.json` e `versionName` in `android/app/build.gradle` (devono coincidere: un test lo controlla); la PWA si aggiorna quando cambia `VERSION` in `sw.js`.

## Non ancora rilasciato

### Novità
- **Circa 400 piatti comuni senza marchio in più** (o con valori nuovi: in tutto circa 500 piatti italiani), per quando mangi al ristorante, in pizzeria, al bar o da parenti e non c'è un'etichetta: antipasti, primi, zuppe, secondi di carne e pesce, contorni, pizze e focacce, street food, panini, colazioni, dolci, regione per regione (bagna cauda, cassoeula, canederli, risi e bisi, tortelli di zucca, passatelli, cacciucco, trippa alla romana, arrosticini, pizza fritta, sartù, tiella, panelle, sfincione, culurgiones, seadas…). 70 hanno i valori **misurati dal CREA** (Tabelle di composizione degli alimenti: carbonara, amatriciana, lasagne, parmigiana, pizza margherita…), gli altri sono **calcolati da una ricetta tipica** con gli ingredienti del dizionario (scritta nel codice, in `src/data/dishes.js` e `src/data/dishesItaly.js`; 15 ingredienti che mancavano, come semola, lardo, savoiardi, trippa e stoccafisso, hanno i valori CREA). Il pannello dice quale delle due. I primi hanno «1 piatto» (di casa) e «1 piatto al ristorante», le pizze la pizza intera e la fetta. Stanno tra gli «Alimenti comuni», sopra i prodotti di marca.
- **Piatti e prodotti tradizionali regione per regione** (dall'elenco dei Prodotti Agroalimentari Tradizionali): 75 piatti nuovi calcolati da ricette tipiche (panissa, polenta taragna, casoncelli, cjalsons, gnudi, pisarei e fasò, maccu di fave, bombette, falsomagro, fiori di zucca fritti, frisella, krumiri, gubana, pardulas…) e 8 alimenti con i valori CREA (pecorino stagionato, pecorino siciliano, soppressata, ciccioli, cardi, fiori di zucca, fave secche, grano saraceno); circa 180 nomi tradizionali (prosciutto di Parma, salame Felino, radicchio di Treviso, cappelletti, brodetto…) trovano la voce che c'era già.
- **«Un piatto di carbonara», «2 fette di pizza»**: si può scrivere così; il contenitore non entra nella ricerca e sceglie la porzione (2 fette, non 2 pizze).
- **Nuova barra in basso: Home · Diario · Progressi.** Il **Diario** mostra cosa hai mangiato giorno per giorno (kcal sull'obiettivo, pasti, umore e nota; un tocco apre il giorno in Home) e, nella scheda «Ricette e pasti», ricette, pasti salvati e alimenti tuoi da aggiungere o correggere.

### Modifiche
- **Progressi più corta**: solo statistiche e peso. «Ultimi 7 giorni» lascia il posto al Diario; acqua e integratori si segnano dalla Home, nelle loro finestre.
- **Impostazioni a elenco**, dall'icona in alto nella Home: tre gruppi di righe con il valore attuale, ogni riga apre la sua sezione.
- **Note del giorno in una finestra**: in Home resta una riga sola, «Com'è andata oggi?», con l'umore e l'inizio della nota; toccandola si apre la finestra con umore e nota. Le emoji dell'umore diventano 5 volti disegnati nello stile delle altre icone, con la tinta della palette (seguono tema chiaro e scuro).
- **Lettura del codice a barre più facile**: la fotocamera analizza le immagini in 1920×1080 invece di 1280×720 e parte già a zoom 2×, così il codice si legge da 15-20 cm dove la messa a fuoco funziona; durante la lettura si sceglie lo zoom (1×, 2×, 3×) e si accende la torcia, e dopo qualche secondo senza lettura compare un consiglio.
- **Ricerca alimenti più ordinata**: l'elenco ha le sezioni «I tuoi alimenti», «Alimenti comuni» e «Prodotti di marca»; la marca va sulla seconda riga (non si taglia più); i doppioni di marca (stesso nome, stessa marca, kcal entro il 5%) restano una riga sola; i chip delle marche contano solo i prodotti con le parole cercate nel nome.
- **Risultati più pertinenti**: singolare e plurale contano, ma la stessa radice non basta più («pizza» non trova il pizzo, «pesca» non trova il pesce spada, «pasta» non trova «pastorizzato»); le mele vengono prima delle melanzane; scrivendo a metà vince la parola più comune («yog» → yogurt); gli alimenti e i prodotti registrati di recente vengono per primi.
- **Nuova icona dell'app** (anello e stella su fondo chiaro): icone della PWA in `assets/` con `purpose: "any maskable"`, favicon e icona per iPhone; icone launcher di Android rigenerate dalla stessa immagine.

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

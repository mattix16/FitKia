# Fitkia

> Diario alimentare e conteggio delle calorie, **mobile-first** e **offline-first**.
> Versione **2.0.0** (2 gennaio 2027) · novità in [CHANGELOG.md](CHANGELOG.md)

Un'app gratuita, senza account e senza pubblicità, che tiene **tutti i dati sul tuo dispositivo** e funziona senza rete.

<p>
  <img src="docs/immagini/home-chiaro.png" width="240" alt="La Home con il tema chiaro: l'anello delle calorie, i pallini della settimana e i macro">
  <img src="docs/immagini/home-scuro.png" width="240" alt="La stessa Home con il tema scuro">
  <img src="docs/immagini/serie.png" width="240" alt="Il foglio della serie: la fiamma Zaffiro dei 30 giorni, le tappe dei colori e il calendario delle ultime quattro settimane">
</p>

## Indice

1. [Funzionalità](#funzionalità)
2. [Stack tecnologico](#stack-tecnologico)
3. [Architettura](#architettura)
4. [Modello dei dati](#modello-dei-dati)
5. [Per iniziare](#per-iniziare)
6. [Convenzioni](#convenzioni)
7. [PWA e offline](#pwa-e-offline)
8. [Android (Capacitor)](#android-capacitor)
9. [Privacy](#privacy)
10. [Roadmap](#roadmap)
11. [Decisioni architetturali](#decisioni-architetturali)
12. [Crediti e licenza](#crediti-e-licenza)

## Funzionalità

Legenda: ✅ fatto · 🚧 in corso · ⬜ da fare

**MVP**
- ✅ Onboarding: nome, età, peso, altezza (cm), sesso, obiettivo
- ✅ Calcolo del fabbisogno (BMR Mifflin-St Jeor, TDEE, obiettivo perdere/mantenere/aumentare)
- ✅ Dashboard: anello calorie (obiettivo / consumate / rimanenti) e macro (proteine, carboidrati, grassi)
- ✅ Diario pasti: colazione, pranzo, cena, snack
- ✅ Ricerca alimenti nel dizionario locale (oltre 1.000 voci, senza l'acqua semplice: 0 kcal e già contata nella scheda Acqua; piatti italiani, formaggi, salumi, pesce, dolci, bevande, integratori, snack di marca) con calcolo dinamico per grammatura
- ✅ Latte, yogurt, tonno, pasta, riso, pollo e pane sono una riga sola: il tipo (scremato, di soia, crudo, cotto, integrale...) si sceglie con un tocco, e l'app propone quello che usi di più
- ✅ Aggiunta in un tocco: a ricerca vuota trovi i tuoi recenti; ogni riga mostra la porzione proposta (quella dell'ultima volta, o la porzione tipica) con le sue kcal, e il «+» la aggiunge subito, con «Annulla»
- ✅ Foglio alimenti più corto: gli alimenti già aggiunti e «Salva come preferito» stanno dietro la barra in fondo («Pranzo · 2 alimenti · 447 kcal»), e «Crea un alimento tuo» compare solo quando cerchi
- ✅ Più cibi nostrani (ossobuco, pizzoccheri, ricciarelli, caciocavallo...) e snack di marca (Twix, Kinder, Pan di Stelle, Pringles...): i tester non li trovavano. I valori delle marche sono verificati su Open Food Facts
- ✅ Dizionario grande: circa 75.000 prodotti venduti in Italia (da Open Food Facts, licenza ODbL) cercabili senza rete in pochi millisecondi, con la marca e la porzione scritta sulla confezione; i risultati vengono a pagine («Mostra altri») e dopo i tuoi alimenti e quelli curati. Si rigenera con `npm run build:dictionary`, con controlli automatici sui valori e sui nomi
- ✅ Ricerca più capace: i refusi si correggono («pomodorri» → «Forse cercavi «pomodori»?», con il tasto per cercare invece ciò che hai scritto; «Mulino» e le altre marche vere non si toccano), le frasi naturali funzionano («una mela», «100g di pasta», «2 uova» propongono 100 g e 120 g) e quando una voce si trova da un sinonimo la riga lo dice («Crema di nocciole e cacao · Nutella»). Nuovi sinonimi (rughetta, chiara d'uovo, carne trita, french fries, granoturco, pasta fredda, the) e il Big Mac; «supplì» non è più un arancino
- ✅ Foglio alimenti senza vicoli ciechi: «indietro» (Esc, tasto Indietro di Android e del browser) scarta prima l'alimento scelto, poi svuota la ricerca, poi chiude il foglio, e l'alimento scelto ha una ✕; il «+» di una riga aggiunge subito la porzione proposta (con «Annulla»), toccare la riga apre il dettaglio: sono due pulsanti separati
- ✅ Foglio alimenti rifinito: Invio nei grammi aggiunge l'alimento; toccando la ricerca dopo un «+» il testo si seleziona (scrivere lo sostituisce); un alimento tuo appena creato si apre pronto da aggiungere, con un messaggio e «Annulla»; righe più basse (più risultati per schermata); decimali sempre con la virgola e «Prot. / Carb. / Gras.» al posto delle sigle P, C e G
- ✅ Giorni passati senza sorprese: con un giorno passato aperto, acqua, integratori e peso della scheda Progressi scrivono su quel giorno (prima finivano su oggi), con la striscia «Stai modificando…» e «Torna a oggi» anche lì e il giorno nei titoli delle schede; il peso del profilo segue sempre la pesata più recente, quindi correggere un giorno vecchio non sposta i tuoi obiettivi. Le barre dei macro cambiano colore oltre l'obiettivo (come l'anello), i pallini della settimana dicono com'è andato ogni giorno e il riepilogo del backup non scrive più «1 pesi»
- ✅ Codice a barre scritto o incollato nella ricerca (anche a gruppi, «8000 5003 10427», o un UPC-A di 12 cifre): si trova il prodotto nel dizionario grande e si aggiunge con il «+»; se non c'è, la riga lo dice (cifra di controllo sbagliata = «Il codice non è valido», altrimenti «Nessun prodotto con questo codice») e sotto resta l'alimento tuo da creare
- ✅ Codice a barre con la fotocamera (solo app Android): il pulsante accanto alla ricerca accende la fotocamera, il codice letto finisce nella ricerca e segue la stessa strada di uno scritto. Funziona senza rete (il modello di ML Kit è dentro l'app); EAN-13, EAN-8, UPC-A e UPC-E (disteso nel suo UPC-A). Nel browser e nella PWA il pulsante non c'è
- ✅ Primo avvio più curato: dopo «Inizia» la Home si apre in cima (e ogni scheda si apre dall'alto), il peso scritto nell'onboarding diventa la prima pesata (grafico e scheda «Peso» non restano vuoti), e l'errore di un campo sparisce appena il campo è giusto («Scegli il sesso» invece di «Seleziona un sesso valido»)
- ✅ Porzione tipica: i prodotti di marca senza porzione scritta sulla confezione (l'83% del dizionario grande) non propongono più 100 g. Per le famiglie che si riconoscono dal nome e dalle kcal (pasta e riso 80 g, biscotti e fette biscottate 30 g, yogurt 125 g, latte 200 g, formaggi 50 g, olio 10 g...) il «+» aggiunge la porzione tipica, scritta come le altre («1 porzione · 80 g»: dall'8/12/2026 tutte le porzioni senza un nome proprio si chiamano così); una porzione dichiarata assurda («200 g» di pasta secca, il vasetto di pesto) si sostituisce. Per il resto resta 100 g. Le regole sono in `src/data/portions.js`
- ✅ Elenco snello: una ricerca larga («yogurt») mostra 12 prodotti veri, non un muro di righe uguali, e le marche in fila come chip, ognuno con il suo numero di prodotti: un tocco e vedi solo quella marca, un altro tocco e torni a tutte. Il dizionario è ripulito dai doppioni quasi identici, dai nomi in francese o tedesco e dalle marche finte («Yogurt», «Bio»)
- ✅ Fibre, grassi saturi, sale e zuccheri (schema dei dati 3): oltre alle kcal e ai tre macro, un alimento, una voce del diario e un «alimento tuo» possono avere questi quattro valori, **facoltativi** («non lo so» non è «0»). Si scrivono nel modulo «alimento tuo» (sezione «Altri valori», vuoti se sull'etichetta non ci sono), compaiono sotto l'anteprima del foglio alimenti (solo quelli noti) e in Home in una riga chiusa «Dettagli» sotto i macro, che somma il giorno e dice quanti alimenti hanno il dato («Fibre 14 g · 6 su 9 alimenti»; «—» se nessuno lo riporta). Niente avvisi rossi (gli obiettivi di questi quattro valori sono arrivati con la 1.1, e si possono spegnere). I vecchi dati e i vecchi backup (v1 e v2) si leggono come prima e mostrano «—». Il dizionario grande e quello curato sono pronti a riceverli (vedi «Modello dei dati»)
- ✅ Ricette: un piatto con più ingredienti (pasta e olio) si salva tra i tuoi alimenti dal pulsante «Ricetta» in alto nel foglio alimenti. Scegli gli ingredienti con la ricerca di sempre, scrivi i grammi di ognuno e il **peso totale dopo la cottura** (obbligatorio: la pasta cotta pesa più della cruda): i valori per 100 g si calcolano su quel peso (80 g di pasta + 10 g di olio = 220 g di piatto → 168 kcal per 100 g) e, se dichiari le porzioni, trovi «1 porzione» già pronta. La ricetta si trova in ricerca e nei Recenti, finisce nel backup e si aggiunge a un pasto come ogni alimento: nel diario resta una voce normale, quindi correggerla dopo non cambia i giorni passati. «Modifica ricetta» la riapre (con «Annulla»); una ricetta lasciata a metà si riprende da «Riprendi ricetta». Fibre, grassi saturi, sale e zuccheri della ricetta si salvano solo se li conoscono tutti gli ingredienti, e il riepilogo dice quali no
- ✅ Water tracker
- ✅ Weight log con storico
- ✅ Impostazioni (ricalcolo dei target)
- ✅ Grafico storico del peso con media mobile a 7 giorni (già visibile dalla prima pesata; ogni pesata, anche l'unica rimasta, si può eliminare)

**Dopo l'MVP**
- ✅ To-do giornaliera integratori (es. creatina)
- ✅ Backup e ripristino dei dati in JSON validato, pasti preferiti e "copia da ieri"
- ✅ Affidabilità dei dati locali: migrazioni dello schema (`migrate()` in `storage.js`), avviso persistente se il salvataggio fallisce, promemoria discreto del backup (mai fatto, oltre 30 giorni, o a un traguardo della serie: si rimanda con un tocco), richiesta di archiviazione persistente e suggerimento "Aggiungi alla Home" su Safari/iOS
- ✅ Diario (`#diary`): cosa hai mangiato giorno per giorno, e un tocco apre quel giorno per correggerlo. Progressi (`#progress`): statistiche, grafico del peso con periodo 30g / 90g / Tutto, misure e foto
- ✅ Peso obiettivo e ritmo settimanale (0,25 / 0,5 / 0,75 kg) che determina le calorie, con linea nel grafico e data stimata di arrivo
- ✅ Pacchetto Android (Capacitor): progetto pronto in `android/`, backup con il menu "Condividi", tasto indietro e icone; resta da provarlo su un telefono
- ✅ Note del giorno: in Home, sotto i pasti, l'umore (5 faccine, dal «Pessimo» all'«Ottimo») e una nota libera per il giorno mostrato, salvate da sole mentre scrivi. Finiscono nel backup (chiave `journal`; un backup di prima si importa con le note vuote)
- ✅ Esporta il diario per il nutrizionista (Impostazioni): periodo 7 / 30 / 90 giorni o tutto, in **PDF** (riepilogo giorno per giorno con la media, poi pasti, alimenti, acqua, peso, umore e note) o **CSV** per Excel (`;`, virgola decimale, una riga per alimento e una per il totale del giorno). Tutto generato sul telefono, senza rete: il PDF lo scrive `src/pdf.js`, senza librerie. Nel browser si scarica, nell'app Android si condivide
- ✅ Pasti salvati e alimenti tuoi più completi: un pasto preferito si rinomina, si correggono i grammi, si tolgono alimenti o si sostituisce con il pasto di adesso; i preferiti si trovano anche cercando per nome. Un alimento tuo si modifica, si elimina con «Annulla», ha una porzione propria e un codice a barre facoltativo; da un prodotto del dizionario «Copia e correggi» ne crea uno tuo. Fino a 200 alimenti tuoi
- ✅ Foto dell'etichetta negli alimenti tuoi: «Scatta una foto» (fotocamera) o «Scegli dalla galleria» nel modulo; la foto si riduce a un JPEG leggero (lato massimo 1000 px), resta sul telefono, in IndexedDB (al massimo 30 foto e 2,5 MB), e si rivede con «Modifica». Entra nel backup
- ✅ Statistiche della settimana e del mese (Progressi): medie di kcal e macro dei giorni registrati (oggi escluso), giorni in target e peso, con il confronto con il periodo prima e le frecce per tornare indietro. Obiettivi dei nutrienti attivi di default con valori di riferimento (fibre ≥ 25 g, sale ≤ 5 g, grassi saturi < 10% e zuccheri < 15% delle kcal), modificabili o spenti in Impostazioni; la Home dice quando un limite è vicino
- ✅ Aspetto e accessibilità (Impostazioni › Aspetto): tema Automatico / Chiaro / Scuro, testo Normale / Grande / Molto grande (le misure del testo sono in rem) e contrasto Normale / Alto (≥ 7:1, bordi visibili). Sono preferenze del dispositivo (`meta.appearance`), fuori dal backup; `test/appearance.test.js` calcola i contrasti WCAG dai colori di `input.css`

**Versione 1.2**
- ✅ Obiettivo di kcal a mano (minimo: metabolismo basale) e macro personalizzati in % o in grammi (`nutrition.js`, `macroGoals.js`)
- ✅ Serie di giorni registrati con Recuperi, ricavata dal diario (`streak.js`); riepilogo «Bene / Da migliorare» (`daySummary.js`)
- ✅ Nutrienti per pasto, fonte dei valori (`data/foodSource.js`), anello a tre stati con le soglie 85% e 105%
- ✅ Misure del corpo (`measures.js`), attività con kcal a mano (`exercise.js`), pasti di domani in una chiave a parte (`plans.js`)
- ✅ Foto dei progressi in IndexedDB, fuori dal backup e con esportazione propria (`progressPhotos.js`)
- ✅ Nutri-Score testuale (`nutriScore.js`): il voto di Open Food Facts su 49.848 prodotti di marca (66,5% del dizionario, formato `v3`, esportazione del 22/12/2026)

**Versione 2.0**
- ✅ Palette «Comfort», chiara e scura: superfici a strati, mai bianco puro su nero, e tre stati senza allarmi (in salita blu, in target salvia, oltre terracotta) sempre accompagnati da un segno. I colori stanno solo in `input.css`; `test/contrast.test.js` ne misura i contrasti in ogni tema
- ✅ La fiamma della serie cambia colore a 1, 3, 7, 14, 30, 60 e 100 giorni (`STREAK_TIERS` in `config.js`, disegno in `ui/streakVisual.js`). Nel foglio: il prossimo colore, le tappe e un calendario a colori. Il badge si può nascondere
- ✅ Ripristino con anteprima: si vede che cosa contiene il file accanto a quello che c'è ora, poi «Unisci» o «Sostituisci» (`mergeBackup.js`, `ui/restore.js`)
- ✅ PDF per il nutrizionista da leggere in 30 secondi: i numeri che contano in cima, poi i giorni (`exportSummary.js`, `pdf.js`). Nel CSV un testo che somiglia a una formula resta testo
- ✅ «Segnala errore su questo alimento»: prepara un testo da copiare e incollare, non invia nulla (`foodReport.js`)
- ✅ Ricerca con «Già usati» in cima; quando il nome non lo chiarisce, la riga dice se il peso è a crudo o da cotto (`data/foodState.js`)
- ✅ Fabbisogno adattivo solo sui giorni completi (almeno il 60% del metabolismo basale), e un valore che manca non conta mai come zero
- ✅ Attività: si tocca tutta la riga, «Cambia» apre un foglio rapido. «Com'è andata oggi?» tiene insieme umore, nota e riepilogo del giorno
- ✅ Una versione nuova si propone in Home e si installa quando lo decidi tu (`ui/appUpdate.js`)

## Stack tecnologico

| Cosa | Scelta | Perché |
|---|---|---|
| Markup | HTML5 semantico | Accessibilità e SEO di base senza dipendenze |
| Stile | Tailwind CSS (CLI, **compilato**) | Design token in un solo posto; il CDN non è per la produzione e rompe l'offline |
| Logica | JavaScript ES2022 (moduli nativi) | Imparare i fondamentali prima di un framework |
| Dati | `localStorage` (`storage.js`) + IndexedDB per le foto (`idb.js`) | I dati restano semplici e sincroni; le foto, che pesano, non riempiono i ~5 MB |
| Offline | Service Worker + Web App Manifest | Installabile e usabile senza rete |
| Test | `node:test` | Zero dipendenze per la logica pura |
| Android | Capacitor | Riusa la stessa web app in una WebView |

## Architettura

### Principio guida

**Core puro, bordi impuri.** I calcoli non sanno che esiste una pagina; tutto ciò che tocca browser (DOM, storage, rete) sta in pochi file di confine.

### Flusso dei dati (a una direzione)

```mermaid
flowchart LR
  E[Evento utente] --> V[validation.js]
  V --> S[store.js]
  S --> ST[(storage.js)]
  S -- subscribe --> R[render in ui/]
  N[nutrition.js] --> R
```

`UI = f(stato)`: la pagina è una rappresentazione dello stato, mai la sua fonte.

### Struttura delle cartelle

```text
fitkia/
├── index.html
├── app.css                  # GENERATO da Tailwind (npm run build:css): si committa, non si modifica a mano
├── tailwind.config.cjs
├── manifest.webmanifest
├── sw.js
├── capacitor.config.json    # app Android: nome, id e cartella web (www/)
├── src/
│   ├── main.js          # bootstrap: l'unico che collega le parti
│   ├── config.js        # costanti, limiti, fasce della serie
│   ├── store.js         # stato + pub/sub
│   ├── storage.js       # unico file che tocca localStorage (con le migrazioni)
│   ├── idb.js           # unico file che tocca IndexedDB (foto delle etichette e dei progressi)
│   ├── native.js        # unico file che parla con Capacitor (app Android): condivisione, tasto indietro, codice a barre, notifiche locali
│   │                    # --- da qui, logica pura ---
│   ├── nutrition.js     # BMR, target, grafico del peso · targets.js (kcal a mano) · macroGoals.js · nutrientGoals.js · targetBand.js (soglie 85-105%) · adaptiveTdee.js · nutriScore.js
│   ├── log.js           # diario dei pasti e somme con la copertura · plans.js (domani) · habits.js (acqua, peso, integratori) · journal.js · measures.js · exercise.js
│   ├── streak.js        # la serie e i Recuperi, ricalcolati ogni volta dal diario · daySummary.js («Bene / Da migliorare») · stats.js · diaryDays.js
│   ├── recipes.js       # ricette · customFood.js (alimenti tuoi) · library.js (pagina Ricette) · foodReport.js («Segnala errore») · scanSeries.js (codici in serie)
│   ├── validation.js    # form e backup: dati grezzi -> dati tipizzati · profile.js · numbers.js (leggere e scrivere i numeri) · units.js (g o ml) · id.js
│   ├── backup.js        # esportazione JSON · mergeBackup.js (anteprima e «Unisci») · autoBackup.js · export.js, exportSummary.js, pdf.js (CSV e PDF, senza librerie)
│   ├── photoStore.js    # foto delle etichette: da localStorage a IndexedDB · labelPhoto.js · progressPhotos.js
│   ├── meta.js          # promemoria del dispositivo, aspetto · reminders.js (notifiche) · router.js (pagine e «indietro») · keyboard.js (tastiera aperta)
│   ├── styles/input.css # sorgente degli stili: Tailwind lo compila in app.css
│   ├── data/            # i dizionari: foods.js e dishes*.js (curati, oltre 1.000 voci), foods-it.tsv (circa 75.000 prodotti di Open Food Facts, GENERATO e poi ripulito a mano), la loro ricerca e il Worker
│   └── ui/              # DOM: una schermata o un foglio per file; sheetStack.js apre e chiude tutte le finestre, focus.js tiene il fuoco al suo posto, streakVisual.js disegna la fiamma
├── scripts/             # build-www.mjs (cartella www/ per Capacitor), make-icons.mjs (icone launcher Android), build-dictionary.mjs (rigenera data/foods-it.tsv)
├── assets/              # icone della PWA (icon-192, icon-512 "any maskable", apple-touch-icon, favicon)
├── design/              # icon-1024.png: l'icona alla massima risoluzione, da cui make-icons.mjs ricava quelle Android
├── android/             # progetto Android (si apre con Android Studio), creato da Capacitor
├── www/                 # GENERATA (npm run build:www): i file dell'app per Capacitor. Ignorata da git
├── docs/                # immagini di questo file, piani e specifiche
├── e2e/                 # prove nel browser (Playwright): browser.cjs il giro completo, upgrade.cjs uno scenario per funzione
└── test/                # node --test; fixtures/app-1.x.0.json sono dati scritti dalle versioni 1.0, 1.1 e 1.2
```

### Regole di dipendenza

- `config.js` non importa nessuno.
- La logica pura (`nutrition.js`, `log.js`, `recipes.js`, `validation.js`) importa solo `config.js` e altra logica pura, senza giri: `log.js` usa `nutrition.js`, `recipes.js` usa `nutrition.js` e `log.js`, `validation.js` usa `nutrition.js` e `recipes.js`. Niente DOM, niente storage.
- `storage.js` importa solo `config.js`.
- `native.js` non importa nessuno: è l'unico file che parla con Capacitor, come `storage.js` lo è per `localStorage`. Legge `Capacitor` al momento della chiamata e nel browser non fa nulla.
- `store.js` importa `storage.js` e `config.js`.
- `data/foods.js`, `data/foodIndex.js` e `data/searchText.js` sono puri (niente DOM, niente storage): gli stessi moduli girano nei test, nell'app e nel Worker. `data/bigDictionary.js` parla con il Worker (`data/foodsWorker.js`) ma non tocca il DOM.
- `ui/*` può importare `store`, `nutrition`, `validation`; **nessun altro modulo importa `ui/*`**.
- Solo `main.js` collega le parti.
- `numbers.js` è l'unico a creare formattatori di numeri: altrimenti ogni schermata scrive le migliaia a modo suo. Un test lo controlla.
- Solo `ui/sheetStack.js` tocca la cronologia del browser per le finestre: `history.back()` è asincrono, e due moduli che lo chiamano si pestano i piedi.
- Ridisegnando una lista il fuoco non si rimette a mano: ci pensa `ui/focus.js`. Un pulsante che può spegnersi mentre lo si preme («−» arrivato in fondo) usa `setOff`, non `disabled`, che gli toglierebbe il fuoco.
- Ciò che scrive l'utente (o arriva da un backup) entra nella pagina solo con `escapeHtml` o `textContent`.

## Modello dei dati

Unità fisse, scritte nei nomi: **kg**, **cm**, **kcal**, **g**.

```js
// Profilo (v1)
{ name, age, weightKg, heightCm, sex: 'male' | 'female', activity, goal }
```

```js
// FoodEntry: una voce del diario. È una fotografia: se l'alimento cambia, il giorno passato resta com'era
{ id, foodId, name, grams, unit?: 'ml', kcal, protein, carbs, fat, fiberG?, satFatG?, saltG?, sugarsG?, quick?: true, missing?: ['fat'] }
// DayLog: logs['2027-01-02'], quattro elenchi di FoodEntry. Chiave = data locale. I totali non si salvano: si ricalcolano
{ breakfast: [], lunch: [], dinner: [], snack: [] }
// Abitudini: acqua in ml per data, una pesata per data, integratori con le spunte del giorno
{ water: { '2027-01-02': 1250 }, weight: [{ date, kg }], supplements: [{ id, name }], checks: { '2027-01-02': ['id'] } }
// Una raccolta a testa: note e umore, attività, misure (una misura non presa non c'è), pasti di domani (fuori dal diario: nessun conto li vede)
journal['2027-01-02']   = { note, mood: 1-5 }
exercises['2027-01-02'] = [{ id, name, kcal, time?, note? }]
measures                = [{ date, waist?, hips?, arm? }]
plans['2027-01-03']     = { breakfast: [{ …FoodEntry, planned: true }], … }
// Serie: solo ciò che dal diario non si ricava. Giorni di fila, record e colore della fiamma si calcolano
streak = { freezes: ['2026-12-20'], ignitedOn: '2027-01-02', hidden: false }
```

Ogni raccolta sta in una chiave di `localStorage` (`STORAGE_KEYS`) dentro una busta `{ v, data }`; `v` è `SCHEMA_VERSION`, oggi 5. Le foto stanno in IndexedDB. `test/upgrade1x.test.js` apre dati scritti dalle versioni 1.0, 1.1 e 1.2 e controlla che non si perda nulla.

### Fibre, grassi saturi, sale e zuccheri (schema 3)

Oltre alle kcal e ai tre macro, un alimento (`per100g`), una voce del diario (`FoodEntry`) e un preferito possono portare quattro valori **facoltativi**, in grammi, con l'unità nel nome: `fiberG`, `satFatG`, `saltG`, `sugarsG`. L'elenco (con le etichette e i decimali) è `EXTENDED_NUTRIENTS` in `config.js`: aggiungere un quinto valore comincia da lì.

- **Assente = sconosciuto, mai zero.** Una chiave mancante vuol dire «nessun dato»; `0` è un dato (l'olio ha 0 g di fibre). Il codice non scrive mai `null` e non inventa mai uno zero: `pickExtended()` (`nutrition.js`) restituisce solo i valori noti e validi, e un campo lasciato vuoto nel modulo «alimento tuo» non ha chiave.
- **Una voce del diario è uno snapshot**: i valori si scalano sui grammi (`scaleEntry`) e si copiano nella voce, come kcal e macro; cambiare l'alimento dopo non cambia i giorni passati.
- **Sale e sodio**: il sale è `(sodio in mg / 1000) × 2,5` (`saltGFromSodiumMg`, `nutrition.js`). Un'etichetta che dà il sodio si converte, una che dà il sale si usa com'è; un sodio mancante o impossibile resta sconosciuto.
- **Il giorno, con la copertura**: `sumExtended` / `dayExtendedTotals` / `mealExtendedTotals` (`log.js`) danno per ogni valore `{ value, knownCount, totalCount }`: la somma dei soli alimenti che lo riportano e quanti sono su quanti. La Home la scrive «Fibre 14 g · 6 su 9 alimenti» (la copertura compare solo se è parziale) e «—» se nessuno lo riporta (`knownCount === 0`): mai «0 g» per un dato che non c'è. Con una copertura parziale il riepilogo del giorno non fa complimenti.
- **Coerenza** (`isPlausibleFood`, `extendedMismatches`, `nutrition.js`): ogni valore sta tra 0 e 100 g per 100 g; con le fibre proteine + carboidrati + grassi + fibre non superano 100 g; i grassi saturi non superano i grassi; gli zuccheri non superano i carboidrati. Nel modulo «alimento tuo» l'errore compare sul campo giusto (e apre da solo «Altri valori»); nel dizionario e nei dati letti un valore che non torna si scarta da solo, senza buttare l'alimento.
- **Backup**: `validation.js` accetta e conserva i quattro valori di voci, preferiti e alimenti tuoi e scarta quelli rovinati; un backup vecchio (senza) si ripristina com'è.
- **Versione**: sono arrivati con lo schema 3. Il passo 2 → 3 (`MIGRATIONS[2]` in `storage.js`) non cambia nulla, perché i campi sono opzionali: i dati e i backup v1 e v2 si leggono come prima (con «—» nei dettagli) e una versione più vecchia dell'app non butta i dati v3. `migrate()` è deterministica e a ogni passo ha un test.
- **Il dizionario curato** (`data/foods.js`): una voce può avere questi valori in `per100g`; si compilano a poco a poco, cominciando dagli alimenti base (tabelle CREA). Nessuno è stato inventato: finché una voce non ha una fonte verificata resta senza, e la schermata scrive «—». `test/foods.test.js` controlla che quelli scritti siano coerenti.
- **Il dizionario grande** (`foods-it.tsv`): il formato `#fitkia-foods v2` ha in più, dopo i flag, fibre, grassi saturi, sale e zuccheri per 100 g (vuoto = sconosciuto); il generatore scrive la `v2` solo se almeno una riga ha un valore noto. Dal 9/12/2026 il file consegnato è `v2`, arricchito dall'esportazione di Open Food Facts dell'8/12 (vedi «Arricchirlo» sotto): zuccheri 98,2%, grassi saturi 98,7%, sale 87,6%, fibre 48,7% delle righe; `test/foods-it-data.test.js` misura la copertura e la confronta con `foods-it.meta.json` (sezione `extended`). `data/foodIndex.js` legge entrambi i formati.

### Ricette

Una ricetta è un **alimento tuo** (`custom: true`) con due campi facoltativi in più, `portions` e `recipe`. Non c'è uno schema nuovo: i dati e i backup di prima si leggono uguali.

```js
// Un alimento tuo che è una ricetta
{
  id: 'custom-…', name: 'Pasta e olio', custom: true,
  per100g: { kcal: 168.18, protein: 3.95, carbs: 28.73, fat: 5.05 },   // DERIVATO: si ricalcola a ogni salvataggio, così ricerca, «+», Recenti e backup lo trattano come ogni alimento
  portions: [{ label: '1 porzione', grams: 110 }],                      // solo se dichiari le porzioni: peso dopo la cottura ÷ porzioni
  recipe: {
    cookedWeightG: 220,                                                 // il peso di TUTTO il piatto finito: obbligatorio, da 10 a 10.000 g
    servings: 2,                                                        // facoltativo, intero da 1 a 50
    ingredients: [                                                      // da 1 a 20 fotografie, come le voci del diario ma senza id
      { foodId: 'pasta', name: 'Pasta (Cruda)', grams: 80, kcal: 282, protein: 8.7, carbs: 63.2, fat: 1.1 },
      { foodId: 'olio-evo', name: 'Olio extravergine', grams: 10, kcal: 88, protein: 0, carbs: 0, fat: 10 },
    ],
  },
}
```

- **Il peso dopo la cottura non si stima**: `computeRecipe` (`recipes.js`, pura) somma le fotografie degli ingredienti e riporta tutto a 100 g su quel peso; senza un peso valido non c'è nessun «per 100 g» (l'anteprima mostra solo il crudo).
- **Fotografie, non riferimenti**: se l'alimento da cui viene un ingrediente cambia o sparisce, la ricetta resta com'era. Aggiungere una ricetta a un pasto crea una voce normale del diario (`makeEntry`), senza traccia della ricetta: modificarla dopo non cambia i giorni passati.
- **Nuovi valori solo se completi**: fibre, grassi saturi, sale e zuccheri della ricetta si salvano solo se li conoscono tutti gli ingredienti (una somma parziale riportata a 100 g sembrerebbe intera); il riepilogo dice cosa non si salva.
- **Coerenza** (`validateRecipe`, `validation.js`, Result Pattern con errori per campo): contano le sole masse: kcal ≤ 900 per 100 g, proteine + carboidrati + grassi (+ fibre) ≤ 100,5 g, ogni nuovo valore ≤ 100. Un peso troppo basso le rompe, e l'errore compare sul campo del peso.
- **Limiti**: `LIMITS.recipe` in `config.js` (20 ingredienti, 10-10.000 g, 1-50 porzioni, e una porzione non supera i 2000 g di una voce del diario); le ricette contano nel tetto comune di 200 alimenti tuoi. Il backup accetta al massimo `BACKUP.maxPortions` (10) porzioni per alimento.
- **Backup**: `cleanRecipe` e `cleanPortions` (`validation.js`) copiano solo i campi noti; una ricetta rovinata fa rifiutare tutto il file, come ogni altro valore; un alimento tuo senza ricetta si legge com'era. Dal disco (`normalizeRecipe`) una ricetta rovinata si perde ma l'alimento resta usabile col suo `per100g`.
- **La schermata** (`ui/recipePanel.js`): è la terza vista del foglio alimenti (Aggiungi, Pasto, Ricetta), non un secondo dialog; per scegliere un ingrediente il foglio torna alla ricerca di sempre con una barra «Torna alla ricetta». La ricetta nuova a metà resta in memoria (non su disco) finché non si salva o non si svuota; la modifica di una ricetta salvata si butta uscendo dalla vista. I due moduli della UI si parlano con callback (`recipePanel.js` non importa `foodPanel.js`).

## Per iniziare

Serve [Node.js](https://nodejs.org) LTS (consigliato installarlo con `fnm`). La prima volta, una sola volta: `npm install`.

```bash
npm install          # scarica Tailwind nella cartella node_modules/ (non si committa)
npm run dev          # genera app.css e serve la cartella su http://localhost:3000 (i moduli ES non funzionano da file://)
npm test             # esegue i test della logica pura
npm run e2e          # prove nel browser (Playwright). Uno scenario solo: node e2e/upgrade.cjs serie
                     # con il motore di Safari o di Firefox: BROWSER=webkit npm run e2e, BROWSER=firefox npm run e2e
npm run build:css    # rigenera app.css (vedi sotto)
npm run watch:css    # come build:css, ma resta in ascolto e rigenera a ogni modifica
```

### Il dizionario grande: `src/data/foods-it.tsv` si genera, non si scrive

Circa 75.000 prodotti venduti in Italia (la pipeline ne tiene fino a 100.000; poi una pulizia a mano ne ha tolti altri: vedi sotto), estratti dall'esportazione di [Open Food Facts](https://world.openfoodfacts.org/data) (dati © contributori di Open Food Facts, licenza ODbL: l'estratto è offerto con la stessa licenza, vedi `src/data/LICENSE-OFF.md`). Una riga per prodotto, già in ordine di rilevanza in Italia; il rapporto dei controlli sta in `foods-it.meta.json`.

- **Rigenerarlo**: scarica `en.openfoodfacts.org.products.csv.gz` (circa 1,5 GB, si aggiorna ogni notte) in una cartella FUORI dal progetto e lancia `npm run build:dictionary -- <percorso> --export-date AAAA-MM-GG`. Si legge in streaming (non si decomprime), serve circa un minuto e mezzo e 300 MB di memoria; lo script stampa quanti prodotti scarta e perché.
- **Fibre, grassi saturi, sale e zuccheri** (schema 3): dall'esportazione la pipeline legge `fiber_100g`, `saturated-fat_100g`, `sugars_100g` e il sale da `salt_100g` o, se manca, da `sodium_100g` × 2,5 (le colonne del sale sono facoltative: un'esportazione senza produce comunque un dizionario valido). Un valore vuoto, illeggibile o fuori scala (0-100 g) resta sconosciuto, mai zero. **Attenzione**: rigenerare dall'esportazione rifà il dizionario da capo e perde la pulizia a mano qui sotto; il file consegnato ha questi valori grazie all'arricchimento (vedi «Arricchirlo senza rigenerarlo»), non a una rigenerazione.
- **Ripulirlo senza riscaricare**: `npm run build:dictionary -- src/data/foods-it.tsv` ripassa un dizionario già generato (doppioni quasi identici, nomi in francese o tedesco, polveri di caffè e tè, marche finte, forma dei caffè e dei tè, valori sospetti, quasi-doppioni tra marche) e aggiorna il suo `foods-it.meta.json`; ripassarlo di nuovo non cambia nulla. Le stesse regole sono nella pipeline completa, prima del tetto. Con `--report ../scarti-dizionario.tsv` (un file FUORI da `src/`) scrive anche l'elenco completo, prodotto per prodotto, di ciò che toglie o nasconde, da aprire con un foglio di calcolo; a video stampa comunque un riepilogo per motivo con qualche esempio. Dopo ogni cambio di `foods-it.tsv` va alzata `VERSION` in `sw.js`.
- **Arricchirlo senza rigenerarlo**: `npm run build:dictionary -- src/data/foods-it.tsv --enrich <percorso/en.openfoodfacts.org.products.csv.gz> --export-date AAAA-MM-GG` aggiunge alle righe che ci sono già zuccheri, grassi saturi, fibre e sale per codice a barre (formato `v2`) e, se l'esportazione ha la colonna `nutriscore_grade`, il voto Nutri-Score di Open Food Facts dei prodotti di marca (da A a E, formato `v3`; Fitkia non lo calcola mai), senza cambiare righe, ordine, nomi, kcal e macro: la pulizia a mano resta. Un valore entra solo se torna con i macro della riga e se le kcal dell'esportazione sono ancora quelle della riga (scarto al più 10 kcal o 10%); gli zeri messi per «non lo so» (0 g di zuccheri con più di 20 g di carboidrati, 0 g di saturi con più di 5 g di grassi) restano sconosciuti. Circa un minuto. L'esportazione si scarica anche dal bucket ufficiale di Open Food Facts su AWS (`https://openfoodfacts-ds.s3.eu-west-3.amazonaws.com/en.openfoodfacts.org.products.csv.gz`), che risponde anche dove `static.openfoodfacts.org` è bloccato.
- **Correzioni approvate a mano**: quello che una regola non può decidere (un «Sale» da 397 kcal, un nome sbagliato, una porzione da 100 g per una crema spalmabile) va in `scripts/data/dictionary-overrides.tsv`, una riga per correzione: codice, azione (`togli`, `nome`, `marca`, `porzione`, `nascondi`), valore, nota. Le applicano sia il ripasso sia la rigenerazione completa, quindi rifare il dizionario dall'esportazione non le perde (con `--overrides file.tsv` se ne usa un altro).
- **Fibre, saturi, sale e zuccheri del dizionario curato**: le voci curate che non li hanno dalle tabelle CREA li prendono da `src/data/curatedExtended.js`, generato da `npm run build:curated-extended` (mediana di almeno 5 prodotti del dizionario grande con lo stesso nome e kcal vicine; le eccezioni sono in `SKIP` nello script). Va rifatto dopo un cambio di `foods-it.tsv` o di `foods.js`.
- **Controllo a tappeto**: `npm run audit:dataset -- --out ..` legge il dizionario grande e quello curato e scrive, fuori dal progetto, `controllo-dataset.md` (quante righe per ogni controllo, con esempi) e `controllo-dataset.tsv` (una riga per rilievo, con la proposta e una colonna «approva» da riempire). Controlla codici a barre malformati o interni al negozio, valori impossibili per il tipo di alimento (un olio al 12% di grassi), 0 kcal sospetti, righe lontane dagli altri prodotti con lo stesso nome, porzioni enormi, doppioni, nomi tagliati o sporchi, marche quasi uguali, bevande che l'app misurerebbe in grammi, sinonimi contesi o fuorvianti del dizionario curato. Non cambia nulla: le proposte approvate si copiano nelle correzioni. I rilievi «automatici» (doppioni con il nome scritto in un altro modo) li toglie già la pulizia: dopo un ripasso sono zero, e un test lo controlla.
- **Valori sospetti** (8/12/2026): il controllo delle kcal con i macro non vede un valore sbagliato ma coerente («Coca cola» da 5 kcal con 1,1 g di zuccheri). Per questo ogni riga si confronta con quelle che hanno lo stesso nome, e si toglie (resta nel rapporto) se: le kcal che solo l'alcol potrebbe spiegare sono più di 350 per 100 g (il «vino» da 660 kcal è la bottiglia intera); il nome ha almeno 8 righe quasi tutte d'accordo e questa ne sta sotto il 40% o sopra il 160% della mediana (le «Fette biscottate» da 35 kcal); oppure il nome è un prodotto di marca (la marca è l'inizio del nome: «Coca-Cola» per «Coca cola») confermato da due righe, e questa se ne scosta di oltre il 40%. Il primo ripasso ne ha tolte 51.
- **Quasi-doppioni tra marche** (8/12/2026): lo stesso prodotto scritto con marche diverse («Nutella · Ferrero», «Nutella · Nutella», «Nutella · Nutella Ferrero») resta nel file con il flag `d` («nascosto»): la ricerca per nome mostra solo la riga più rilevante, ma il codice a barre di ognuna si trova ancora quando lo si scansiona. Vale solo per i nomi che sono un prodotto di marca e hanno al massimo 6 marche: un nome generico («Mozzarella», «Pane») ha marche che sono prodotti diversi, e restano tutte. Il primo ripasso ne ha nascoste 93.
- **Pulizia a mano** (27/11/2026, script Python del proprietario: anomalie, nomi in francese o tedesco, prodotti simili o doppi, acque senza calorie già contate nell'acqua giornaliera): ha tolto 18.875 righe. Chi la rifà deve togliere righe SENZA cambiare l'ordine (l'ordine è la rilevanza in Italia: ordinando per codice a barre la ricerca mostrerebbe prima i prodotti meno noti) e poi lanciare il ripasso qui sopra: le righe che mancano rispetto al rapporto si contano come «curate» e il rapporto resta coerente. Dei prodotti tolti restano altri codici dello stesso prodotto (Coca-Cola, Barilla «Spaghetti n. 5»); i crudi (farine, pasta e riso secchi, carni) sono ancora dentro: da riconsiderare con le ricette.
- **Cosa entra** (le regole sono in `scripts/lib/dictionary.mjs`, provate da `test/dictionary-build.test.js`): codice a barre valido; nome presente e pulito (via emoji, alfabeti non latini, TUTTO MAIUSCOLO, il peso in coda); kcal, proteine, carboidrati e grassi per 100 g che tornano tra loro (4P+4C+9G, tenendo conto di fibre, polioli e alcol; kJ e kcal d'accordo; gli zuccheri non oltre i carboidrati); nessun errore di qualità segnalato da Open Food Facts; almeno una scansione o una scheda completa al 45%; un solo prodotto per nome, marca e kcal (anche se le kcal differiscono di poco: è lo stesso prodotto con più codici); niente nomi in francese o tedesco; le «marche» che sono un tipo di prodotto («Yogurt», «Bio») si azzerano; per i nomi che hanno davvero due forme (caffè, espresso, tè, cappuccino: 1 kcal per 100 g il preparato, 397 la polvere) resta solo il preparato, con «(preparato)» nel nome: nessuno mangia il caffè in polvere, nemmeno se il nome dice già «solubile», «macinato» o «in cialde» (con le kcal di una polvere la riga si toglie); si tolgono anche le righe che si chiamano solo «Caffè», «Espresso», «Tè» o «Cappuccino» ma hanno valori impossibili per una bevanda (un «Caffè» da 583 kcal). Si ordina per rilevanza in Italia (scansioni fatte in Italia, prefisso italiano del codice, completezza della scheda) e si tiene il tetto di 100.000. `test/foods-it-data.test.js` controlla che il file consegnato sia fatto bene.
- **Qualità della ricerca, misurata**: `test/search-quality.test.js` prova 68 ricerche tipiche (pane, pasta, latticini, carne, frutta, bevande, marche, quantità e refusi) con la ricerca vera e chiede che l'alimento atteso sia nei primi 3 risultati per almeno 9 su 10. Quando una esce dai primi 3 il test lo scrive, con ciò che è uscito al suo posto.
- **Cercare**: `data/foodIndex.js` (puro) cerca per inizio di parola nel nome e nella marca, senza accenti e con singolare e plurale uguali, in pochi millisecondi; `data/foodsWorker.js` lo carica la prima volta che si apre il pannello alimenti e lavora fuori dal thread dello schermo (senza Worker si ripiega sullo stesso thread). Nel diario un prodotto è `off-<codice a barre>`, con il nome e la marca scelti al momento dell'aggiunta come ogni altra voce: se il file cambia, il diario non cambia.

### Gli stili: `app.css` si genera, non si scrive

Il CSS dell'app non gira più nel browser: **Tailwind lo compila prima**, e l'app carica un file già pronto (`app.css`). Per questo funziona anche offline al primo avvio.

- `src/styles/input.css` è il sorgente: variabili del tema (chiaro/scuro) e componenti (`.card`, `.chip`...).
- `tailwind.config.cjs` dice a Tailwind quali file leggere (`index.html` e `src/**/*.js`) e definisce i colori.
- Tailwind genera **solo le classi che trova scritte per intero** in quei file. Per questo nel codice le classi variabili sono sempre stringhe intere (`'bg-danger'`), mai costruite a pezzi (`'bg-' + nome`): una classe costruita a pezzi non verrebbe generata.
- `app.css` **si committa**, ma non si modifica a mano. Dopo aver cambiato delle classi in `index.html` o in `src/`, oppure `input.css`, rilancia `npm run build:css` (o tieni acceso `npm run watch:css`).

## Convenzioni

- Funzioni e variabili `camelCase`, costanti `UPPER_SNAKE`, id HTML `kebab-case`.
- Ogni grandezza fisica ha l'unità nel nome (`heightCm`, `weightKg`).
- Una costante o chiave di storage si definisce **una sola volta** in `config.js`.
- Commit in stile [Conventional Commits](https://www.conventionalcommits.org/it/) (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`).

## PWA e offline

- App shell in precache (HTML, CSS, JS, icone; i font sono quelli di sistema), cache con il nome della versione: `VERSION` in `sw.js` è la versione di `package.json` (un test lo controlla), con un suffisso `-2`, `-3` per una correzione che esce senza cambiarla.
- Asset statici: cache-first. Nessuna API esterna: tutto funziona senza rete.
- Il dizionario grande (circa 6 MB) si scarica a parte, «al meglio» (`OPTIONAL` in `sw.js`): se la rete cade durante l'installazione l'app si installa lo stesso e lo salva la prima volta che serve.
- Una versione nuova si scarica in background e aspetta: in Home compare «È pronta una versione nuova» con «Aggiorna ora», altrimenti arriva alla prossima apertura. Le cache vecchie si tolgono in `activate`.

### Come provare l'offline

Su `localhost` il service worker è spento di proposito (nasconderebbe le modifiche), quindi serve un indirizzo diverso:

1. `npm run build:css`, poi `npx serve . -l 3000` e apri `http://fitkia.localhost:3000` in Chrome: è un contesto sicuro come `localhost`, ma lì il service worker si registra.
2. DevTools › Application › Service Workers: aspetta «activated and is running». In Cache Storage c'è `fitkia-` seguito da `VERSION`.
3. Spunta **Offline** (stessa scheda) e ricarica: l'app si apre, si cerca un alimento, si registra un pasto.
4. Per l'aggiornamento: togli Offline, cambia il suffisso di `VERSION` in `sw.js` (es. `2.0.0-9`) e ricarica: in Home compare «È pronta una versione nuova».

`node e2e/upgrade.cjs versione` fa da solo lo stesso giro con un server finto.

## Android (Capacitor)

L'app Android è **la stessa web app** dentro una WebView, impacchettata da [Capacitor](https://capacitorjs.com) (versione 8). Il progetto è già pronto nella cartella `android/`.

### Cosa serve (una volta sola)

- **Android Studio** 2025.2.1 o più recente ([developer.android.com/studio](https://developer.android.com/studio)). Include il JDK: non va installato a parte.
- Al primo avvio, il wizard con l'installazione "Standard" scarica l'**Android SDK**. In *Settings → Languages & Frameworks → Android SDK* deve esserci almeno una *SDK Platform* con API 24 o superiore (il progetto compila con la 36).
- Per provare l'app: un **emulatore** (*Device Manager → Create Device*) oppure un **telefono Android** con il "Debug USB" attivo.

### Provarla

```bash
npm run android:sync    # rigenera app.css, ricrea www/ e la copia nel progetto Android
npm run android:open    # apre il progetto in Android Studio
```

In Android Studio attendi la "Gradle sync" (la prima volta scarica diversi GB e può durare parecchi minuti) e premi ▶ **Run**. Dopo ogni modifica a HTML, CSS o JavaScript: `npm run android:sync` e di nuovo ▶. Dopo aver cambiato le icone (`npm run icons`) vale lo stesso.

### Come funziona

- `npm run build:www` copia nella cartella `www/` **solo** i file dell'app (`index.html`, `app.css`, `manifest.webmanifest`, `src/`, `assets/`): niente test, docs né service worker. Un file nuovo fuori da quelle voci non arriva nell'app: va aggiunto in `scripts/build-www.mjs`.
- L'app gira da `https://localhost` dentro la WebView. Il service worker non serve (i file sono già nel pacchetto) e `main.js` non lo registra su `localhost`.
- `src/native.js` è l'unico punto di contatto con Android. Non c'è un bundler: i plugin (`Share`, `Filesystem`, `App`, `BarcodeScanner`) non si importano, li inietta il ponte di Capacitor in `window.Capacitor.Plugins`.
  - **Backup**: la WebView non scarica file, quindi nell'app il backup si scrive nella cache e si apre il menu **Condividi** di Android (Drive, e-mail, Telegram...). Se l'utente chiude il menu senza scegliere, la data dell'ultimo backup non cambia.
  - **Codice a barre** (`@capacitor-mlkit/barcode-scanning`, `scanBarcode` in `native.js`): `startScan` usa il modello di ML Kit incluso nell'APK (qualche MB in più), quindi legge senza rete e senza Google Play; non si usa `scan()`, che scarica un modulo da Google Play. La fotocamera è disegnata DIETRO la WebView: mentre è accesa `html.scanning` (in `input.css`) rende trasparente la pagina e lascia visibile solo `#scan-dialog` (riquadro e «Annulla»). Una `<dialog>` modale non eredita la visibilità dal `body` (Chrome le dà `visibility: visible`): per questo la regola nomina anche `dialog:modal`. Il permesso `CAMERA` si chiede al primo tocco; «indietro» o «Annulla» spengono la fotocamera.
  - **Tasto indietro**: chiude la finestra aperta; poi torna a oggi o alla Home; dalla Home di oggi esce dall'app (logica pura in `router.js`, `backAction`). Nel foglio alimenti «indietro» (Esc, il tasto di Android, quello del browser) è una scaletta (`foodSheetBack`): scarta l'alimento scelto (si torna all'elenco, la ricerca resta), poi svuota la ricerca, poi chiude il foglio; nel browser il tasto Indietro passa da una voce di cronologia sola per tutte le finestre (`ui/sheetStack.js`, `history.pushState` + `popstate`). L'alimento scelto ha una ✕ per scartarlo con un tocco.
- **Dati**: la WebView ha la *sua* `localStorage`, separata da quella del sito o della PWA. Per portare i dati dal browser all'app: *Impostazioni → Scarica backup* nel browser, poi *Ripristina da un backup* nell'app.
- Barre di sistema e tastiera: a tutto schermo con il plugin `SystemBars` di Capacitor 8 (configurato in `capacitor.config.json`); sfondo e schermata di avvio seguono il tema chiaro/scuro (`android/app/src/main/res/values*/colors.xml`, gli stessi colori di `--canvas` in `input.css`).
  - Il tema di avvio (`AppTheme.NoActionBarLaunch`) deve avere `windowActionBar=false` e `windowNoTitle=true`: da Android 12 `Theme.SplashScreen` non li toglie più e, poiché `MainActivity` crea la finestra a tutto schermo prima del cambio di tema, sopra la pagina comparirebbe la barra "Fitkia" (e con la tastiera la pagina si restringerebbe due volte). Un test lo protegge.
  - Con la tastiera aperta la barra in basso si ritira (`ui/keyboard.js` imposta `data-keyboard` su `<html>`, il CSS la nasconde): altrimenti resterebbe sopra la tastiera a coprire i campi.

### Scelte da conoscere

- **`appId` = `it.fitkia.app`**: identifica l'app su Android e sul Play Store e **non si può più cambiare dopo la pubblicazione**. Se vuoi un altro, cambialo ora: `capacitor.config.json`, `android/app/build.gradle` (due punti), `strings.xml` e la cartella `java/it/fitkia/app/` con il `package` di `MainActivity.java`. Un test (`test/android.test.js`) controlla che combacino.
- **`androidScheme: "https"` è fissato**: la `localStorage` è legata all'indirizzo (`https://localhost`); cambiarlo farebbe perdere i dati agli utenti.
- **Backup automatico di Android disattivato** (`allowBackup="false"`): quello di Google copierebbe il diario e il peso nell'account Google dell'utente, contro la promessa "i dati restano sul dispositivo". Il backup è quello manuale (file JSON). Un test lo protegge; per cambiare idea modifica manifest e test.
- Il permesso `INTERNET` è ancora nel manifest (lo mette il modello di Capacitor), ma l'app non fa richieste di rete. Toglierlo renderebbe verificabile "nessun invio di dati"; conviene farlo dopo la prima prova riuscita su un telefono.

### Per pubblicare

- **Versione**: `versionCode` (intero, +1 a ogni rilascio, non torna mai indietro) e `versionName` in `android/app/build.gradle`; `versionName` deve essere uguale a `"version"` di `package.json`. La 2.0.0 è `versionCode 4`. `test/version.test.js` controlla tutti i posti dove la versione si ripete: app, Android, `sw.js`, questo file e il CHANGELOG.
- *Build → Generate Signed App Bundle* (il Play Store vuole l'`.aab`). Conserva con cura la chiave di firma (keystore) e la sua password: senza, non si può più aggiornare l'app.
- **Target API**: il progetto compila e punta ad API 36 (`android/variables.gradle`), quella richiesta dal Play Store dal 31 agosto 2026.
- **Informativa sulla privacy**: è `privacy.html` (vedi [Privacy](#privacy)). Il Play Store vuole un indirizzo web pubblico: con GitHub Pages attivo sul ramo `main` è `https://mattix16.github.io/FitKia/privacy.html`.
- **Play Console, schede da compilare**:
  - *Sicurezza dei dati* (Data safety): nessun dato raccolto né condiviso (i dati trattati solo sul dispositivo non contano come "raccolti").
  - *Dichiarazione delle app per la salute* (Health apps): categoria alimentazione e controllo del peso; l'app non usa Health Connect.
  - *Eliminazione dei dati*: non ci sono account, quindi non serve un link per chiedere la cancellazione; i dati si cancellano da *Impostazioni → Elimina tutti i dati* o disinstallando l'app.
  - *Classificazione dei contenuti* e *Pubblico di destinazione*: maggiori di 13 anni, come scritto nell'informativa.

### Icone

Le icone della PWA sono i PNG in `assets/` (192 e 512 con `purpose: "any maskable"`, più `apple-touch-icon.png` e `favicon-32x32.png`): il disegno (anello e stella) sta dentro la zona sicura delle icone maskable, quindi la stessa immagine va bene sia intera sia ritagliata dal telefono. Le icone launcher di Android si ricavano da `design/icon-1024.png` con `scripts/make-icons.mjs`: lo sfondo chiaro e il disegno vengono separati nei due livelli dell'icona adattiva (Android 8+), più l'icona classica e quella tonda per i telefoni vecchi. Per cambiare icona si sostituiscono quei PNG, poi `npm run icons` e `npm run android:sync`. Un test controlla misure, trasparenze e che il disegno resti nella zona sicura (cerchio di 72 dp su 108).

## Privacy

Fitkia tratta dati sulla salute. Scelta di progetto: **tutto resta sul dispositivo**, nessun account, nessun invio a server. Le stime caloriche non sono consigli medici. Nell'app Android il backup automatico di Google è disattivato: i dati lasciano il telefono solo per un backup che scegli tu. La fotocamera (solo per leggere il codice a barre) lavora sul telefono: nessuna immagine viene salvata o inviata.

**Fonti dei dati nutrizionali.** I valori per 100 g sono indicativi (medie arrotondate da tabelle italiane e internazionali): controllali sull'etichetta di ciò che compri. I piatti comuni (`src/data/dishes.js`, `src/data/dishesItaly.js`) dicono la loro fonte: i valori misurati dal [CREA](https://www.alimentinutrizione.it/tabelle-nutrizionali) (Tabelle di composizione degli alimenti, codice della scheda accanto a ogni piatto) o il calcolo da una ricetta tipica, con ingredienti e pesi scritti nel file. Quelli dei prodotti di marca vengono da [Open Food Facts](https://openfoodfacts.org) (dati © contributori di Open Food Facts, licenza ODbL): alcune voci curate sono state verificate lì, e un estratto di circa 75.000 prodotti venduti in Italia sta dentro l'app (`src/data/foods-it.tsv`, con la licenza in `src/data/LICENSE-OFF.md`). Sono scritti da volontari e possono contenere errori. La citazione è sotto i risultati e in Impostazioni; l'app non fa richieste di rete.

**Informativa e cancellazione.** L'informativa completa è `privacy.html`: una pagina autonoma (niente script né risorse esterne) che l'app apre in una finestra da *Impostazioni → Privacy* (anche senza rete: è in `www/` e nel precache del service worker) e che, pubblicata online, è l'indirizzo da dare al Play Store. Se cambia ciò che l'app fa con i dati, aggiorna la pagina e la sua data **prima** del rilascio.

*Impostazioni → Elimina tutti i dati* cancella le foto in IndexedDB, tutte le chiavi di `localStorage` (`STORAGE_KEYS`, `resetAll` in `store.js`) e, nell'app Android, anche le copie dei backup rimaste nella cache (`removeBackupCopies` in `native.js`); poi l'app riparte dall'onboarding. Il dizionario degli alimenti nella cache del service worker non contiene dati personali e resta.

## Roadmap

| Milestone | Contenuto | Fatto quando | Stato |
|---|---|---|---|
| **M0 Fondamenta** | README, `config`, `nutrition`, `validation`, `storage`, `store`, test | I test della logica passano senza aprire il browser | ✅ |
| **M1 Onboarding + Dashboard** | Form validato, persistenza, anello e macro dallo stato | Ricarico la pagina e ritrovo il mio profilo e i miei target | ✅ |
| **M2 Diario** | Dizionario cibi, ricerca, grammatura, aggiunta al pasto | Registro una giornata intera e i totali tornano | ✅ |
| **M3 Salute quotidiana** | Acqua, peso, impostazioni, to-do integratori | Acqua, peso e integratori restano sul giorno giusto | ✅ |
| **M4 PWA vera** | Tailwind compilato, font di sistema (niente da scaricare), SW completo, icone nuove nella palette | Apro l'app in modalità aereo e registro un pasto | ✅ |
| **M5 Android** | Capacitor ✅ (progetto `android/`, backup con "Condividi", tasto indietro, icone); codice a barre con la fotocamera ✅; promemoria pasti e acqua con notifiche locali ✅; resta la prova su un telefono | Installo l'APK su un telefono e ripristino un backup | 🚧 |
| **M6 Lancio 2.0** | Palette «Comfort», fiamma a colori, ripristino con anteprima, PDF riscritto, aggiornamento che si propone | I dati di 1.0, 1.1 e 1.2 si aprono nella 2.0 senza perdere niente | ✅ |

## Decisioni architetturali

Breve registro del *perché* delle scelte, per ricordarle fra sei mesi.

| # | Decisione | Motivo | Compromesso |
|---|---|---|---|
| 1 | Vanilla JS con moduli ES, senza framework | Capire i fondamentali | Il rendering va scritto a mano |
| 2 | Logica pura separata dal DOM | Testabile senza browser | Più file e più indirezione |
| 3 | Un unico store con pub/sub | Una sola fonte di verità | Ridisegna intere sezioni a ogni cambio |
| 4 | `localStorage` isolato in `storage.js` | Migrare a IndexedDB toccando un file | Sincrono e limitato (~5 MB) |
| 5 | Tailwind compilato, non CDN | Offline e prestazioni | Serve un passo di build |
| 6 | L'unità sta nel nome (`heightCm`, `weightKg`, `saltG`) | 1,75 e 175 sono tutti e due numeri validi: il nome dice quale dei due è giusto | Nomi più lunghi, conversioni solo ai bordi |
| 7 | Un valore assente è sconosciuto, mai zero | Uno zero inventato falsa somme, medie e complimenti | Ogni somma porta con sé la copertura («6 su 9 alimenti») |
| 8 | Foto in IndexedDB, tutto il resto in `localStorage` | Una foto pesa quanto mesi di diario | Due archivi da salvare e da cancellare |

## Crediti e licenza

- **Prodotti di marca**: [Open Food Facts](https://openfoodfacts.org), dati © contributori, licenza [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). L'estratto `src/data/foods-it.tsv` è offerto con la stessa licenza (`src/data/LICENSE-OFF.md`).
- **Piatti e alimenti comuni**: valori delle [Tabelle di composizione degli alimenti](https://www.alimentinutrizione.it/tabelle-nutrizionali) del CREA dove indicato, altrimenti calcolati da ricette tipiche.
- **App Android**: [Capacitor](https://capacitorjs.com) e ML Kit per il codice a barre.
- **Codice**: per ora non ha una licenza aperta. Si può leggere; per riusarlo serve il permesso dell'autore.

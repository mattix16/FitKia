// La versione mostrata in Impostazioni e nelle segnalazioni: la stessa di package.json (un test lo controlla), del nome di versione Android e del CHANGELOG.
export const APP_VERSION = '2.0.0';
/** Dove finiscono domande e segnalazioni: l'app non invia nulla da sola, si apre solo toccando il link (lo stesso dell'informativa sulla privacy). */
export const PROJECT_ISSUES_URL = 'https://github.com/mattix16/FitKia/issues';

// Versione della FORMA dei dati salvati. 2 = il profilo ha anche targetWeightKg e weeklyRateKg (passo 1 -> 2 in storage.js).
// 3 = alimenti, voci del diario e preferiti possono avere i nutrienti estesi (EXTENDED_NUTRIENTS): campi OPZIONALI, quindi nessun dato cambia forma (passo 2 -> 3 in storage.js),
// ma una versione più vecchia dell'app che trova dati v3 li legge così come sono e non li butta (vedi `migrate`).
// Gli altri campi opzionali che non cambiano la forma di ciò che c'è già NON alzano la versione (vedi `favorites` e `meta` sotto).
// 4 = il profilo può avere l'obiettivo di kcal scritto a mano (manualKcal) e i macro personalizzati (macroGoals): campi OPZIONALI, nessun dato cambia forma (passo 3 -> 4).
// 5 = tre raccolte nuove, ognuna nella sua chiave: misure del corpo, attività, pasti pianificati (`measures`, `exercises`, `plans`). Quello che c'era non cambia forma (passo 4 -> 5).
export const SCHEMA_VERSION = 5;

// Nutrienti oltre alle kcal e ai tre macro (schema 3). Tutti in GRAMMI, tutti OPZIONALI: un valore assente (undefined, o la chiave mancante) vuol dire «sconosciuto»,
// MAI zero: «0 g di fibre» è un dato (l'olio non ne ha), «nessun dato» no. Le chiavi portano l'unità nel nome; `decimals` è l'arrotondamento di una porzione
// (il sale di una porzione è spesso sotto il grammo: due decimali).
export const EXTENDED_NUTRIENTS = [
  { key: 'fiberG',  label: 'Fibre',         decimals: 1 },
  { key: 'satFatG', label: 'Grassi saturi', decimals: 1 },
  { key: 'saltG',   label: 'Sale',          decimals: 2 },
  { key: 'sugarsG', label: 'Zuccheri',      decimals: 1 },
];
export const EXTENDED_KEYS = EXTENDED_NUTRIENTS.map(nutrient => nutrient.key);   // derivato: non si può disallineare

// Obiettivi giornalieri per i nutrienti estesi (statistiche e obiettivi, 2026-12-06). Valori di RIFERIMENTO per un adulto, non prescrizioni mediche:
//   fibre almeno 25 g (EFSA, LARN); sale al massimo 5 g (OMS); grassi saturi sotto il 10% delle kcal (OMS, LARN); zuccheri totali sotto il 15% delle kcal (LARN).
// `kind` 'min' = da raggiungere (le fibre), 'max' = da non superare. Con `kcalShare` il valore si ricava dall'obiettivo di kcal (grammi = kcal × quota ÷ kcal per grammo).
// `limits` = cosa si può scrivere in Impostazioni (grammi). Una chiave per ogni nutriente esteso (un test lo controlla).
export const NUTRIENT_GOALS = [
  { key: 'fiberG',  kind: 'min', grams: 25, limits: { min: 5, max: 100 }, reference: 'almeno 25 g' },
  { key: 'satFatG', kind: 'max', kcalShare: 0.10, kcalPerGram: 9, limits: { min: 5, max: 100 }, reference: 'meno del 10% delle kcal' },
  { key: 'saltG',   kind: 'max', grams: 5, limits: { min: 1, max: 20 }, reference: 'al massimo 5 g' },
  { key: 'sugarsG', kind: 'max', kcalShare: 0.15, kcalPerGram: 4, limits: { min: 5, max: 300 }, reference: 'meno del 15% delle kcal' },
];
// Cosa vale un nutriente di cui l'utente non ha scelto nulla: 'auto' = il valore di riferimento qui sopra, 'off' = nessun obiettivo.
export const DEFAULT_NUTRIENT_GOAL = 'auto';
// Un limite massimo è «quasi raggiunto» dal 90% in su: la Home lo dice prima che si superi.
export const NUTRIENT_NEAR_SHARE = 0.9;
export const STORAGE_KEYS = { profile: 'fitkia:v1:profile', logs: 'fitkia:v1:logs', habits: 'fitkia:v1:habits', customFoods: 'fitkia:v1:foods', favorites: 'fitkia:v1:favorites',
  meta: 'fitkia:v1:meta', journal: 'fitkia:v1:journal', labelPhotos: 'fitkia:v1:labels', streak: 'fitkia:v1:streak',
  measures: 'fitkia:v1:measures', exercises: 'fitkia:v1:exercises', plans: 'fitkia:v1:plans' };
// Una chiave nuova = dati OPZIONALI: chi aggiorna l'app trova [] al posto dei preferiti (o i valori vuoti di `meta`) e nient'altro cambia (SCHEMA_VERSION resta 1).
// `meta` = promemoria del dispositivo (ultimo backup, suggerimenti già chiusi): non fa parte del backup (vedi meta.js).
// `journal` = note e umore di ogni giorno (vedi journal.js): opzionale come i preferiti, quindi SCHEMA_VERSION non sale. Entra nel backup.
// `labelPhotos` = foto dell'etichetta degli alimenti tuoi (vedi labelPhoto.js): opzionale, entra nel backup.

// Le foto stanno in IndexedDB (idb.js, photoStore.js); `labelPhotos` in localStorage resta per chi aggiorna (si sposta da sola) e per i browser senza IndexedDB.
// Questo segno dice che lo spostamento è avvenuto: se IndexedDB non si apre, le foto non sono perse, sono solo irraggiungibili.
export const LABELS_MOVED_KEY = 'fitkia:v1:labels-moved';
// «Elimina tutti i dati» con l'archivio delle foto che non risponde: si cancella alla prossima apertura, prima di leggere qualunque foto.
export const PHOTOS_WIPE_KEY = 'fitkia:v1:photos-wipe';

// `streak` = ciò che la serie non può ricavare dal diario (vedi streak.js): Recuperi già confermati, ultima accensione vista, badge nascosto. Opzionale, entra nel backup.

// Misure del corpo (measures.js), in cm con un decimale. I limiti fermano solo gli errori di battitura.
export const MEASURES = [
  { id: 'waist', label: 'Vita', min: 30, max: 250 },
  { id: 'hips', label: 'Fianchi', min: 40, max: 250 },
  { id: 'arm', label: 'Braccio', min: 10, max: 80 },
];

// Attività scritte a mano (exercise.js). Il massimo ferma solo gli errori di battitura.
export const EXERCISE = { maxKcal: 5000, maxName: 60, maxNote: 200, maxPerDay: 500 };

// Riepilogo del giorno (daySummary.js): su oggi compare dalle `hour`; proteine «a posto» dal 90% dell'obiettivo; al massimo `maxGood` cose riuscite.
export const SUMMARY = { hour: 18, proteinShare: 0.9, maxGood: 2 };

// La serie di giorni registrati (streak.js). Un Recupero ogni `freezeEvery` giorni di fila, al massimo `maxFreezes` in riserva; `keepFreezes` = quante date tiene il registro.
export const MAX_FREEZES = 1;

/**
 * Le fasce della fiamma: l'UNICA mappa di soglie, nomi, colori e forma. `from` = giorni di fila da cui vale; `color` = il nome del colore, come si legge nel foglio («4 giorni alla fiamma Corallo»);
 * `light`/`dark` = [fiamma, luce interna] nei due temi: la prima sta ad almeno 3:1 sulla scheda e le fasce si distinguono tra loro (test/streakTiers.test.js);
 * `scale` e `layers` = quanto è grande e che strati ha (li disegna ui/streakVisual.js). Cambiare una fascia = cambiare una riga qui.
 */
export const STREAK_TIERS = [
  { id: 'dormant', from: 0, name: 'Brace spenta', color: 'Cenere', light: ['#8E8780', '#8E8780'], dark: ['#8B8682', '#8B8682'], scale: 0.9, layers: [] },
  { id: 'spark', from: 1, name: 'Scintilla', color: 'Ambra', light: ['#CB8038', '#FBD9AC'], dark: ['#E9B680', '#FEEACF'], scale: 0.8, layers: ['core'] },
  { id: 'warm', from: 3, name: 'Ritmo', color: 'Albicocca', light: ['#DB693A', '#FBC7A0'], dark: ['#EB966A', '#FFDABC'], scale: 0.9, layers: ['core'] },
  { id: 'steady', from: 7, name: 'Prima settimana', color: 'Corallo', light: ['#C9545A', '#F7B7B0'], dark: ['#E27C78', '#FFD0CB'], scale: 1, layers: ['halo', 'core'] },
  { id: 'golden', from: 14, name: 'Costanza', color: 'Miele', light: ['#AC870A', '#F5DA74'], dark: ['#D9C05C', '#FFF3C4'], scale: 1, layers: ['halo', 'inner', 'core', 'glint'] },
  { id: 'azure', from: 30, name: 'Abitudine', color: 'Zaffiro', light: ['#3F7DCC', '#B2D5F9'], dark: ['#78ABEA', '#DCEBFF'], scale: 1, layers: ['halo', 'inner', 'core'] },
  { id: 'indigo', from: 60, name: 'Solida', color: 'Lavanda', light: ['#7661CB', '#D0B3F1'], dark: ['#A091EC', '#E9D5FB'], scale: 1, layers: ['halo', 'gradient', 'core'] },
  { id: 'master', from: 100, name: 'Centenario', color: 'Giada', light: ['#1F8D7B', '#A8E3D1'], dark: ['#66C0AB', '#D6F6EB'], scale: 1, layers: ['halo', 'line', 'core'] },
];
/** Oggi è registrato e ieri l'ha salvato un Recupero: la fiamma si fa di ghiaccio, qualunque sia la fascia. */
export const STREAK_FROZEN = { name: 'Recupero usato', color: 'Ghiaccio', light: ['#2A6C88', '#CDE8F2'], dark: ['#A4D0E2', '#DDF0F7'], layers: ['core'] };
/** Dopo i 100 giorni il colore non cambia più: a queste due soglie si aggiunge solo una scintilla accanto alla fiamma. */
export const STREAK_GLINTS = [180, 365];
export const STREAK = { freezeEvery: 7, maxFreezes: MAX_FREEZES, milestones: [...STREAK_TIERS.map(tier => tier.from).filter(from => from > 1), ...STREAK_GLINTS], calendarWeeks: 4, keepFreezes: 200 };

// Foto dell'etichetta (labelPhoto.js): JPEG ridotto a `maxSide` px, al massimo `maxLength` caratteri l'una, `maxPhotos` in tutto e `budget` caratteri insieme
// (localStorage tiene circa 5 milioni di caratteri per tutta l'app: il diario di anni ne usa poche centinaia di migliaia).
export const LABEL_PHOTO = { maxSide: 1000, quality: 0.6, maxLength: 200_000, maxPhotos: 30, budget: 2_500_000 };

// Foto dei progressi (progressPhotos.js), solo in IndexedDB: lato lungo e qualità dell'immagine e della miniatura; maxImageLength = il massimo accettato per foto importando un file (caratteri).
export const PROGRESS_PHOTO = { maxSide: 1280, quality: 0.8, thumbSide: 320, thumbQuality: 0.78, maxNote: 120, maxImageLength: 6_000_000, maxFileBytes: 200_000_000 };
export const PHOTO_ANGLES = [{ id: 'front', label: 'Fronte' }, { id: 'side', label: 'Lato' }, { id: 'back', label: 'Schiena' }];

// Umore del giorno (journal.js): l'id si salva (1..5); etichetta e tinta servono solo alla UI (l'icona è un volto SVG in ui/icons.js, `mood1`..`mood5`)
// e all'esportazione (nel PDF e nel CSV si scrive l'etichetta). `tone` = token della palette, come le altre icone tinte.
export const MOODS = [
  { id: 1, label: 'Pessimo', tone: 'over-fill' },
  { id: 2, label: 'Così così', tone: 'carbs' },
  { id: 3, label: 'Normale', tone: 'fat' },
  { id: 4, label: 'Bene', tone: 'water' },
  { id: 5, label: 'Ottimo', tone: 'brand' },
];
export const NOTE_MAX_LENGTH = 1000;   // caratteri della nota di un giorno

// Aspetto (meta.appearance): preferenze di QUESTO dispositivo, fuori dal backup. Gli id si salvano e finiscono negli attributi data-* di <html> letti dal CSS.
export const THEME_OPTIONS = [
  { id: 'auto',  label: 'Automatico' },
  { id: 'light', label: 'Chiaro' },
  { id: 'dark',  label: 'Scuro' },
];
export const TEXT_SIZE_OPTIONS = [
  { id: 'normal', label: 'Normale' },
  { id: 'large',  label: 'Grande' },
  { id: 'xlarge', label: 'Molto grande' },
];
export const CONTRAST_OPTIONS = [
  { id: 'normal', label: 'Normale' },
  { id: 'high',   label: 'Alto' },
];
// Colore dell'app (accento, pulsanti, sfondo): vale con ogni tema. swatch = il pallino nella scelta (colore fisso: deve mostrare il colore anche quando non è attivo).
export const PALETTE_OPTIONS = [
  { id: 'blue', label: 'Azzurro', swatch: '108 139 218' },
  { id: 'pink', label: 'Rosa',    swatch: '204 110 152' },
];
export const DEFAULT_APPEARANCE = { theme: 'auto', palette: 'blue', textSize: 'normal', contrast: 'normal' };

// Esportazione per il nutrizionista (export.js): periodi in giorni di CALENDARIO fino a oggi compreso (null = tutto il diario).
export const EXPORT_RANGES = [
  { id: '7',   label: '7 giorni',  days: 7 },
  { id: '30',  label: '30 giorni', days: 30 },
  { id: '90',  label: '90 giorni', days: 90 },
  { id: 'all', label: 'Tutto',     days: null },
];
export const DEFAULT_EXPORT_RANGE = '30';
export const EXPORT_MAX_WEEKS = 14;             // fino a qui il PDF riassume per settimana, oltre per mese (una pagina di righe non si legge in 30 secondi)

export const SEX_OFFSET = { male: 5, female: -161 };                       // Mifflin-St Jeor
// Come GOAL_OPTIONS: gli id si salvano e sono le chiavi di SEX_OFFSET (un test lo controlla); l'etichetta serve solo alla UI.
export const SEX_OPTIONS = [
  { id: 'male',   label: 'Maschio' },
  { id: 'female', label: 'Femmina' },
];
export const ACTIVITY = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725 };
// Gli id si salvano e non cambiano mai; label e hint servono solo alla UI (le schede di scelta si generano da qui, vedi choiceMarkup in ui/forms.js).
export const GOAL_OPTIONS = [
  { id: 'lose',     label: 'Perdere peso' },
  { id: 'maintain', label: 'Mantenere il peso' },
  { id: 'gain',     label: 'Aumentare di peso' },
];
export const GOALS = GOAL_OPTIONS.map(option => option.id); // derivato: non si può disallineare

export const ACTIVITY_OPTIONS = [
  { id: 'sedentary', label: 'Sedentario', hint: 'poco o nessun esercizio' },
  { id: 'light',     label: 'Leggero',    hint: '1-3 allenamenti a settimana' },
  { id: 'moderate',  label: 'Moderato',   hint: '3-5 allenamenti a settimana' },
  { id: 'active',    label: 'Intenso',    hint: '6-7 allenamenti a settimana' },
];
// Obiettivo di kcal scritto a mano (targets.js). Il minimo è il metabolismo basale della persona; `min` serve solo a scartare un valore rovinato letto dal disco.
export const MANUAL_KCAL = { min: 500, max: 6000 };

// Macro personalizzati (macroGoals.js). Preset = quote delle kcal: bilanciato sta nelle fasce di riferimento per un adulto (LARN: carboidrati 45-60%, grassi 20-35%).
export const MACRO_KEYS = ['protein', 'carbs', 'fat'];
export const MACRO_KCAL = { protein: 4, carbs: 4, fat: 9 };
export const MACRO_PRESETS = [
  { id: 'balanced', label: 'Bilanciato',          protein: 25, carbs: 45, fat: 30 },
  { id: 'protein',  label: 'Più proteine',        protein: 35, carbs: 35, fat: 30 },
  { id: 'lowcarb',  label: 'Meno carboidrati',    protein: 30, carbs: 25, fat: 45 },
];
export const MACRO_GRAM_LIMITS = { protein: 500, carbs: 1000, fat: 400 };
export const MACRO_WARNINGS = { minFatShare: 0.2, maxDelta: 0.05 };       // grassi sotto il 20% delle kcal, totale lontano più del 5%: si avvisa, non si blocca

export const DEFAULT_SETTINGS = { goal: 'lose', activity: 'sedentary' };

// Ritmo di peso: kg a settimana -> kcal al giorno. ~7700 kcal per kg è una regola pratica, una STIMA e non una prescrizione.
// Gli id (0.25, 0.5, 0.75) si salvano nel profilo (weeklyRateKg); label e hint servono solo alla UI.
export const KCAL_PER_KG = 7700;
export const RATE_OPTIONS = [
  { id: 0.25, label: 'Lento',  hint: '0,25 kg a settimana' },
  { id: 0.5,  label: 'Medio',  hint: '0,5 kg a settimana' },
  { id: 0.75, label: 'Veloce', hint: '0,75 kg a settimana' },
];
export const RATES = RATE_OPTIONS.map(option => option.id);          // derivato: non si può disallineare
export const DEFAULT_RATE = { lose: 0.5, gain: 0.25 };               // ritmo proposto per obiettivo ('maintain' non ha ritmo)

export const LIMITS = {                                                    // altezza in CM
  profileName: { max: 60 },
  age: { min: 16, max: 100 },
  weightKg: { min: 30, max: 300 },
  heightCm: { min: 100, max: 250 },
  grams: { min: 1, max: 2000 },
  supplementName: { min: 1, max: 30 },
  customFood: { nameMax: 40, kcalMax: 900, macroMax: 100, portionLabelMax: 30 },   // portionLabelMax: «1 barretta», la porzione propria di un alimento tuo
  favoriteName: { min: 1, max: 30 },
  // Ricette (Fase 3): una ricetta è un alimento tuo (conta nel tetto di MAX_CUSTOM_FOODS) con gli ingredienti dentro. I grammi di un ingrediente sono quelli di LIMITS.grams;
  // il peso dopo la cottura è quello di tutto il piatto (una pentola grande può superare i 2 kg di una singola voce del diario); le porzioni sono un intero.
  recipe: { maxIngredients: 20, cookedWeightG: { min: 10, max: 10000 }, servings: { min: 1, max: 50 } },
};

// Diario (M3)
export const DIARY_PAGE_DAYS = 14;      // giorni mostrati nel Diario prima di «Mostra altri giorni» (e quanti se ne aggiungono a ogni tocco)
export const TARGET_BAND = { min: 0.85, max: 1.05 };   // "giorno in target" = kcal tra l'85% e il 105% dell'obiettivo
export const WEIGHT_HISTORY_SHOWN = 7;  // pesi mostrati nell'elenco
// Periodi del grafico peso (giorni di CALENDARIO; null = tutto lo storico). L'id si salva in meta.weightRange.
export const WEIGHT_RANGES = [
  { id: '30', label: '30g', days: 30 },
  { id: '90', label: '90g', days: 90 },
  { id: 'all', label: 'Tutto', days: null },
];
export const DEFAULT_WEIGHT_RANGE = '30';
// Statistiche settimanali e mensili (pagina Progressi). Settimane da lunedì a domenica, mesi di calendario. L'id si salva in meta.statsPeriod.
export const STATS_PERIODS = [
  { id: 'week',  label: 'Settimana' },
  { id: 'month', label: 'Mese' },
];
export const DEFAULT_STATS_PERIOD = 'week';
export const MAX_STATS_BACK = 24;            // quanti periodi indietro si può andare con «‹» (sei mesi di settimane, due anni di mesi)
export const WEIGHT_TREND_DAYS = 28;         // finestra con cui si misura il ritmo reale (kg a settimana)
export const MIN_TREND_KG_PER_WEEK = 0.05;   // sotto questa velocità il trend è "fermo": non si stima una data
export const MAX_ETA_WEEKS = 104;            // oltre 2 anni non si stima una data
export const TARGET_SCALE_GAP_KG = 6;        // il peso obiettivo entra nella scala del grafico solo se dista meno di così dai dati
export const MOVING_AVERAGE_DAYS = 7;   // finestra (giorni di CALENDARIO) della media mobile del peso
export const WEIGHT_CHART = { width: 320, height: 150, padding: 30 }; // area SVG del grafico (viewBox); il margine sinistro ospita le etichette in kg
export const MAX_SUPPLEMENTS = 10;
export const MAX_CUSTOM_FOODS = 200;   // alimenti tuoi (ricette comprese): con i codici a barre 50 finivano presto (2026-12-06)
export const MAX_FAVORITES = 20;        // pasti preferiti salvati
export const MAX_FAVORITE_ITEMS = 30;   // alimenti in un pasto preferito
export const RECENT_FOODS_SHOWN = 8;  // chip "Recenti" nel pannello
export const RECENT_DAYS = 30;         // quanti giorni indietro cercare i cibi ricorrenti
export const FREQUENT_DAYS = 90;       // scheda «Più usati» del pannello: gli alimenti registrati più volte negli ultimi 90 giorni, in qualsiasi pasto
// «Copia da un altro giorno» (2026-12-08): i giorni proposti sono quelli prima del giorno aperto con quel pasto non vuoto, fino a COPY_SOURCE_DAYS indietro.
export const COPY_SOURCE_DAYS = 60;
export const COPY_SOURCES_SHOWN = 7;
// Aggiunta rapida (2026-12-08): solo kcal (e, se vuoi, i macro) senza cercare un alimento. La voce ha `quick: true` e grammi FINTI (QUICK_ADD.grams) perché ogni voce
// del diario ha i grammi: così backup e versioni precedenti la leggono come una voce normale. L'app non mostra mai quei grammi.
export const QUICK_ADD = { grams: 100, kcalMax: 5000, macroMax: 500, nameMax: 40, defaultName: 'Aggiunta rapida' };
// Acqua: valori INDICATIVI (regola pratica ~35 ml per kg, arrotondata a 250 ml), non una prescrizione medica.
export const WATER = { stepMl: 250, maxMl: 10000, minGoalMl: 1500, maxGoalMl: 4000, mlPerKg: 35 };

// Alimenti comuni mostrati in una ricerca (i tuoi ci sono sempre tutti: vedi firstMatches in data/foods.js). Da tre lettere in su una ricerca ne trova un centinaio al massimo;
// una lettera sola ne trova centinaia, e disegnarle tutte fermava la tastiera per un attimo.
export const MAX_RESULTS = 120;
export const USED_RESULTS_SHOWN = 4;  // righe «Già usati» in cima a una ricerca: gli alimenti registrati di recente che la ricerca nomina
export const SEARCH_PAUSE_MS = 150;   // i prodotti di marca si cercano quando si smette di scrivere per un attimo: i tuoi alimenti e quelli curati invece si vedono subito a ogni lettera

// Tastiera del telefono (keyboard.js): di quanto deve ridursi l'altezza visibile, con un campo di testo attivo, perché la si consideri aperta.
// Più di una barra degli indirizzi che si ritira (~60 px), meno di qualunque tastiera (200 px e oltre).
export const KEYBOARD_MIN_SHRINK_PX = 120;

export const RING_RADIUS = 64;
export const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;               // ~402.1

// I pasti: id stabili (si salvano), etichette solo per la UI. Un posto solo, usato da UI, log e test.
export const MEALS = [
  { id: 'breakfast', label: 'Colazione', named: 'la colazione', empty: 'Aggiungi la colazione' },
  { id: 'lunch',     label: 'Pranzo',    named: 'il pranzo',    empty: 'Aggiungi il pranzo' },
  { id: 'dinner',    label: 'Cena',      named: 'la cena',      empty: 'Aggiungi la cena' },
  { id: 'snack',     label: 'Snack',     named: 'lo snack',     empty: 'Aggiungi uno snack' },
];

// Promemoria backup (meta.js): dopo quanti giorni si ricorda, per quanto si rimanda, e quanti giorni di diario servono per chiedere il primo.
export const BACKUP_REMINDER_DAYS = 30;
export const BACKUP_SNOOZE_DAYS = 7;
export const BACKUP_MIN_DATA_DAYS = 3;
// Il giorno di un traguardo della serie (da `from` giorni) è una buona occasione, se l'ultimo backup ha almeno `minDays` giorni.
export const BACKUP_MILESTONE = { from: 7, minDays: 7 };

// Backup automatico (solo app Android, vedi autoBackup.js): se acceso, una volta ogni `everyDays` giorni scrive un file di backup in Documenti/<folder>
// e tiene solo gli ultimi `keep`. È una cartella pubblica del telefono: i file restano anche se si disinstalla l'app, e nessun dato esce dal dispositivo.
export const AUTO_BACKUP = { everyDays: 7, keep: 4, folder: 'Fitkia' };

// Fabbisogno adattivo (vedi adaptiveTdee.js): le kcal che il corpo consuma davvero, ricavate da quanto si è mangiato e da come è cambiato il peso.
//   windowDays: quanti giorni indietro si guardano (oggi escluso, perché è ancora in corso); minLoggedDays: giorni con il diario compilato;
//   minDayBmrShare: un giorno sotto questa quota del metabolismo basale è lasciato a metà e non conta. Un pasto solo arriva al massimo al 55% circa, un giorno intero a dieta
//   sta sopra l'85% (l'obiettivo non scende mai sotto il basale): al 60% una sola colazione non fa sembrare più basso il fabbisogno, e quasi nessun giorno vero resta fuori;
//   minWeighIns e minSpanDays: pesate e distanza tra la prima e l'ultima, perché un trend su pochi giorni è solo acqua e sale;
//   everyDays: ogni quanti giorni si aggiorna; maxStepKcal: di quanto può cambiare in un aggiornamento (un mese strano non stravolge l'obiettivo);
//   minBmrFactor / maxBmrFactor: una stima fuori da BMR × 1,0…2,4 vuol dire quasi sempre un diario incompleto, e non si usa.
export const ADAPTIVE_TDEE = { windowDays: 21, minLoggedDays: 14, minDayBmrShare: 0.6, minWeighIns: 3, minSpanDays: 14, everyDays: 7, maxStepKcal: 250, minBmrFactor: 1.0, maxBmrFactor: 2.4 };

// Promemoria (notifiche locali dell'app Android, vedi reminders.js). Tutti SPENTI di default: li accende l'utente in Impostazioni.
// Le notifiche si programmano una per una per i prossimi `daysAhead` giorni e si riprogrammano a ogni apertura e a ogni modifica del diario:
// così quella di oggi salta se il pasto è già segnato o l'acqua è già all'obiettivo. Gli id stanno tra idBase e idBase + 999 (si cancellano solo quelli).
export const REMINDERS = {
  daysAhead: 7,
  idBase: 7000,
  mealTimes: { breakfast: '08:00', lunch: '13:00', dinner: '20:00', snack: '16:30' },   // orari proposti; gli id sono quelli di MEALS
  water: { from: '09:00', to: '21:00', everyHours: 2 },
  waterEveryOptions: [1, 2, 3],                                                          // ogni quante ore (scelte nella UI)
  maxWaterPerDay: 16,
};

// Backup (export/import). I limiti rifiutano file enormi o costruiti ad arte PRIMA che tocchino lo stato.
export const BACKUP = {
  appId: 'fitkia',
  maxBytes: 16 * 1024 * 1024, // 16 MB: ogni backup che l'app sa creare deve potersi ripristinare. localStorage tiene circa 5 MB, le foto delle etichette 2,5; i file fino alla 1.2.0 hanno in più gli spazi
  maxDays: 3650,             // giorni di diario accettati (10 anni)
  maxEntriesPerMeal: 100,
  maxPortions: 10,           // porzioni di un alimento personale (una ricetta ne ha al massimo una; il tetto serve a rifiutare gli elenchi costruiti ad arte)
  maxWeights: 3650,
  maxTextLength: 120,        // nomi e id
};

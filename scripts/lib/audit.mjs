// Il controllo a tappeto dei dati degli alimenti (2026-12-09): ogni riga del dizionario grande (src/data/foods-it.tsv), ogni voce curata (src/data/foods.js, FOODS)
// e i loro sinonimi (aliases), confrontati con regole semplici e con le altre righe. PURO: niente file e niente rete; lo usa scripts/audit-dataset.mjs.
//
// Ogni controllo dà dei «rilievi»: { check, code, name, brand, kcal, protein, carbs, fat, detail, proposal, auto }. `auto` = la pulizia del dizionario (tidyRows) lo
// corregge da sola alla prossima rigenerazione o ripasso (regola sicura e riproducibile); tutto il resto è una proposta da approvare a mano.
// I dati vengono da Open Food Facts e sono scritti da volontari: qui sono testo da controllare, mai istruzioni.

const fold = text => String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const squash = text => fold(text).replace(/ /g, '');
const words = text => fold(text).split(' ').filter(Boolean);
const atwater = ({ protein, carbs, fat }) => 4 * protein + 4 * carbs + 9 * fat;

/** I controlli, con il titolo del rapporto e cosa si propone. L'ordine è quello del rapporto. */
export const CHECKS = {
  'codice-cifra-controllo': { group: 'Codici a barre', title: 'Cifra di controllo sbagliata (codice EAN/GTIN malformato)',
    proposal: 'Il codice non può uscire da una scansione: la riga si trova solo per nome. Da tenere (il nome e i valori possono essere giusti); da correggere a mano solo se si conosce il codice vero.' },
  'codice-uso-interno': { group: 'Codici a barre', title: 'Codice «a circolazione interna» (prefisso 2: peso variabile o codice di un solo negozio)',
    proposal: 'Lo stesso codice può essere un altro prodotto in un altro negozio: una scansione potrebbe trovare il prodotto sbagliato. Proposta: trovarli per nome ma non per codice.' },
  'codice-troncato': { group: 'Codici a barre', title: 'Codice EAN-8 che sembra un EAN-13 troncato (comincia con 0, 1 o 2 e la cifra di controllo non torna)',
    proposal: 'Probabile codice copiato a metà: non si può ricostruire. Come per la cifra di controllo, resta trovabile per nome.' },
  'valori-macro-oltre-100': { group: 'Valori nutrizionali', title: 'Proteine + carboidrati + grassi oltre 100 g',
    proposal: 'Entro 100,5 g è l\'arrotondamento dell\'etichetta: nessuna correzione.' },
  'valori-kcal-zero': { group: 'Valori nutrizionali', title: '0 kcal per un alimento che non è acqua, tè, tisana, sale, aceto, dolcificante o bibita zero',
    proposal: 'Da togliere: i valori sono quelli della bevanda preparata scritti per il prodotto secco, o mancano.' },
  'valori-categoria': { group: 'Valori nutrizionali', title: 'Valori che non sono quelli del tipo di alimento che dice il nome',
    proposal: 'Da togliere, salvo che il nome sia sbagliato: vedi il motivo di ogni riga.' },
  'valori-gruppo-lontani': { group: 'Valori nutrizionali', title: 'Kcal lontane da quelle degli altri prodotti con lo stesso nome (soglie più larghe della pulizia automatica)',
    proposal: 'Da controllare: sotto il 50% o sopra il 150% della mediana di almeno 5 righe, con almeno 60 kcal di differenza. Spesso è un prodotto diverso dal nome corto.' },
  'porzione-sospetta': { group: 'Valori nutrizionali', title: 'Porzione della confezione poco credibile',
    proposal: 'Porzione da azzerare (resta 100 g o la porzione tipica).' },
  'doppione-sicuro': { group: 'Doppioni', title: 'Doppione: stesso nome scritto in un altro modo, stessa marca, kcal entro il 10%',
    proposal: 'Tolto dalla pulizia del dizionario (si tiene la riga più rilevante).' },
  'doppione-stessi-valori': { group: 'Doppioni', title: 'Probabile doppione: stessa marca, stessi valori al decimale e un nome contenuto nell\'altro',
    proposal: 'Da nascondere dalla ricerca (resta per il codice a barre), dopo un controllo: a volte sono gusti diversi con valori uguali.' },
  'doppione-valori-diversi': { group: 'Doppioni', title: 'Stesso nome e stessa marca con kcal molto diverse',
    proposal: 'Due prodotti diversi con lo stesso nome (gusto, formato light) o un valore sbagliato: da guardare uno per uno.' },
  'nome-troncato': { group: 'Nomi e marche', title: 'Nome che sembra tagliato (finisce con una parola di collegamento o al limite dei 60 caratteri)',
    proposal: 'Da accorciare a mano dove serve; l\'app lo mostra comunque intero.' },
  'nome-sporco': { group: 'Nomi e marche', title: 'Nome con resti di confezione, codici o caratteri strani',
    proposal: 'Da ripulire: vedi il motivo.' },
  'nome-straniero': { group: 'Nomi e marche', title: 'Nome in inglese o in un\'altra lingua (parole che la pulizia non conosce ancora)',
    proposal: 'Da togliere se esiste lo stesso prodotto con il nome italiano; altrimenti da tenere.' },
  'nome-uguale-marca': { group: 'Nomi e marche', title: 'Nome uguale alla marca, e la marca ha altri prodotti (il nome non dice quale)',
    proposal: 'Da togliere o rinominare: nella ricerca non si capisce cosa sia.' },
  'marca-troncata': { group: 'Nomi e marche', title: 'Marca vicina al limite di 24 caratteri che finisce con una parola corta: forse tagliata', proposal: 'Da completare o accorciare a mano.' },
  'marca-simile': { group: 'Nomi e marche', title: 'Marche quasi uguali (una lettera di differenza) che sono probabilmente la stessa',
    proposal: 'Da unificare con un alias in BRAND_ALIASES (scripts/lib/dictionary.mjs) dopo il controllo.' },
  'marca-generica': { group: 'Nomi e marche', title: 'Marca che è una parola generica (tipo di prodotto o etichetta)',
    proposal: 'Da aggiungere a NOT_A_BRAND (la marca si azzera).' },
  'bevanda-in-grammi': { group: 'Bevande e unità', title: 'Bevanda che l\'app misurerebbe in grammi (non riconosciuta come bevanda da portions.js)',
    proposal: 'Da aggiungere alle regole delle porzioni da bere: così diventa ml con la PR delle porzioni in ml.' },
  'curato-doppione': { group: 'Dizionario curato e sinonimi', title: 'Voci curate con lo stesso nome o lo stesso id', proposal: 'Da unire.' },
  'curato-sinonimo-conteso': { group: 'Dizionario curato e sinonimi', title: 'Sinonimo usato da più voci curate (la ricerca non sa quale scegliere)',
    proposal: 'Da lasciare a una voce sola.' },
  'curato-sinonimo-inutile': { group: 'Dizionario curato e sinonimi', title: 'Sinonimo uguale al nome della voce o al nome di un\'altra voce',
    proposal: 'Inutile o fuorviante: da togliere.' },
  'curato-sinonimo-lontano': { group: 'Dizionario curato e sinonimi', title: 'Sinonimo che nel dizionario grande indica prodotti con kcal molto diverse dalla voce curata',
    proposal: 'Da controllare: chi cerca quel sinonimo potrebbe volere un altro alimento.' },
  'curato-valori': { group: 'Dizionario curato e sinonimi', title: 'Voce curata con valori incoerenti (kcal, macro, zuccheri, saturi, fibre)',
    proposal: 'Da correggere nella voce.' },
  'curato-vs-prodotti': { group: 'Dizionario curato e sinonimi', title: 'Voce curata lontana dalla mediana dei prodotti con lo stesso nome',
    proposal: 'Da controllare con le tabelle CREA: la voce o i prodotti hanno un valore diverso.' },
  'curato-porzione': { group: 'Dizionario curato e sinonimi', title: 'Porzione curata poco credibile (meno di 1 g, più di 1 kg o più di 1.500 kcal)',
    proposal: 'Da correggere.' },
};

// ---------- Codici a barre ----------

/** La cifra di controllo GS1 di un codice di 8, 12, 13 o 14 cifre torna? */
export function hasValidCheckDigit(code) {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  const digits = [...code].map(Number);
  const check = digits.pop();
  const sum = digits.reverse().reduce((total, digit, i) => total + digit * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** Codice a circolazione interna: EAN-13 che comincia con 2 (200-299: peso variabile o codici di un solo negozio). Gli EAN-8 che cominciano con 2 no: Lidl li stampa su tutte le confezioni. */
export const isInStoreCode = code => code.length === 13 && code[0] === '2';

// ---------- Valori: le famiglie riconoscibili dal nome ----------

const ZERO_WORDS = /\b(?:acqua|acque|water|te|the|thé|tisana|tisane|infuso|infusi|infusion|camomilla|sale|sali|sal|sel|aceto|dolcificante|edulcorante|stevia|sucralosio|zero|diet|light|lievito|bicarbonato|caffe|espresso|decaffeinato|orzo|ginseng|soda|seltz|tonica|linfa|linfe|aroma|aromi|colorante|addensante|gelatina|agar|cremor|pectina|vaniglina|bustine|filtri|foglie|fiori|rooibos|mate|karkade|carcade|tiglio|valeriana|melissa|finocchio|zenzero|menta|malva|liquirizia|cola|pepsi|coke|integratore|magnesio|melatonina|drenante|depurativa|digestiva|rilassante|sera|notte|benessere|ventre|stomaco|colon|reflux|tea|chai)\b/;

/** Il nome dice che 0 kcal sono normali (acqua, tè, tisane, sale, aceto, dolcificanti, bibite zero)? */
export const zeroIsNormal = name => ZERO_WORDS.test(fold(name));

const has = (text, list) => list.some(word => text.includes(` ${word} `));

/**
 * Le famiglie che si riconoscono dal nome e i valori che una riga di quella famiglia deve avere. `when` = parole del nome (ne basta una, a parole intere);
 * `first` = deve essere la prima parola; `not` = parole che escludono (piatti, condimenti, prodotti diversi con la stessa parola); `ok(riga)` = i valori vanno bene.
 * Solo i nomi corti (al più `maxWords` parole, di solito 3): in un nome lungo la parola è spesso un ingrediente o un gusto («Riso nocciola e cacao» è una bevanda).
 * Le soglie sono larghe di proposito: qui si cercano solo i valori impossibili per la famiglia (un olio al 20% di grassi, uno zucchero da 40 kcal), non le differenze tra marche.
 */
export const FAMILIES = [
  { id: 'olio', when: ['olio'], first: true, not: ['sott', 'tonno', 'sgombro', 'sardine', 'acciughe', 'filetti', 'carciofi', 'carciofini', 'funghi', 'pomodori', 'peperoncino', 'melanzane', 'verdure',
    'crema', 'spray', 'condimento', 'salsa', 'pesto', 'maionese', 'sapone', 'balsamo', 'essenziale', 'patatine', 'chips', 'cracker', 'crackers', 'taralli', 'grissini', 'focaccia', 'biscotti', 'olive', 'pasta', 'paté', 'pate'],
    maxWords: 6, ok: r => r.fat >= 80 && r.kcal >= 700, why: 'un olio ha circa 100 g di grassi e 900 kcal' },
  { id: 'burro', when: ['burro'], first: true, not: ['arachidi', 'cacao', 'karite', 'mandorle', 'noci', 'nocciole', 'anacardi', 'pistacchio', 'biscotti', 'frollini', 'salvia', 'acciughe', 'tartufo', 'chiarificato', 'spalmabile', 'light', 'leggero', 'cocco', 'girasole'],
    ok: r => r.fat >= 60 && r.kcal >= 550, why: 'il burro ha più di 80 g di grassi e circa 750 kcal' },
  { id: 'zucchero', when: ['zucchero'], first: true, not: ['velo', 'senza', 'meno', 'ridotto', 'filato', 'bustine', 'stevia', 'dolcificante', 'light', 'cocco', 'canna integrale'],
    ok: r => r.carbs >= 85 && r.kcal >= 340, why: 'lo zucchero è quasi tutto carboidrati, circa 390 kcal' },
  { id: 'miele', when: ['miele'], first: true, not: ['caramelle', 'biscotti', 'yogurt', 'cereali', 'barretta', 'senape', 'salsa', 'tisana', 'te', 'propoli', 'balsamico', 'sciroppo', 'gelee'],
    ok: r => r.carbs >= 65 && r.kcal >= 250 && r.kcal <= 360, why: 'il miele ha circa 80 g di zuccheri e 300-330 kcal' },
  { id: 'farina', when: ['farina'], first: true, not: ['pane', 'biscotti', 'cracker', 'crackers', 'gallette', 'grissini', 'taralli', 'pasta', 'pizza', 'piadina', 'crespelle', 'preparato', 'impasto', 'lievito', 'pan', 'frolla',
    'cocco', 'lino', 'semi', 'mandorle', 'mandorla', 'nocciole', 'canapa', 'arachidi', 'girasole', 'zucca', 'sesamo', 'chia', 'grillo', 'insetti', 'pistacchio', 'noci'],
    ok: r => r.kcal >= 280 && r.kcal <= 480, why: 'una farina secca ha da 300 a 450 kcal' },
  { id: 'pasta-secca', when: ['spaghetti', 'penne', 'fusilli', 'rigatoni', 'farfalle', 'linguine', 'bucatini', 'paccheri', 'mezze maniche', 'tortiglioni', 'sedanini', 'maccheroni', 'ditalini', 'casarecce'], first: true,
    not: ['sugo', 'salsa', 'pronti', 'pronte', 'pronto', 'cotti', 'cotte', 'surgelati', 'surgelate', 'freschi', 'fresche', 'fresca', 'fresco', 'insalata', 'gratinati', 'carbonara', 'amatriciana', 'pesto', 'pomodoro', 'ragu', 'bolognese',
      'tonno', 'verdure', 'funghi', 'gamberi', 'frutti', 'vongole', 'scoglio', 'formaggio', 'formaggi', 'piatto', 'kit', 'arrabbiata', 'aglio', 'mare', 'konjac', 'shirataki', 'zucchine', 'salmone', 'basilico'],
    maxWords: 2, ok: r => r.kcal >= 270 && r.kcal <= 420, why: 'la pasta secca ha da 340 a 370 kcal (quella fresca all\'uovo circa 280)' },
  { id: 'riso', when: ['riso'], first: true, not: ['soffiato', 'soffiati', 'latte', 'bevanda', 'drink', 'gallette', 'galletta', 'crackers', 'cracker', 'farina', 'insalata', 'pronto', 'cotto', 'risotto', 'sugo', 'cantonese',
    'curry', 'piatto', 'budino', 'dolce', 'crema', 'chips', 'snack', 'sfoglie', 'tortine', 'barretta', 'cialde', 'aceto', 'vino', 'sake', 'noodles', 'vermicelli', 'spaghetti', 'carta', 'fogli', 'pollo', 'verdure', 'funghi', 'zucca', 'gamberi', 'mare',
    'frutti', 'basmati pronto', 'microonde', 'minuti', 'busta', 'veloce', 'tortino', 'arancini', 'supplì', 'suppli', 'crocchette', 'polpette', 'burger', 'gelato', 'torta', 'cereali', 'fiocchi', 'muesli', 'croccante', 'croccanti', 'cioccolato'],
    maxWords: 2, ok: r => r.kcal >= 300 && r.kcal <= 400, why: 'il riso crudo ha da 330 a 370 kcal' },
  { id: 'sale', when: ['sale'], first: true, not: ['crackers', 'cracker', 'taralli', 'grissini', 'patatine', 'chips', 'arachidi', 'mandorle', 'pistacchi', 'noccioline', 'caramello', 'biscotti', 'snack', 'fiocchi', 'pane', 'focaccia', 'gallette', 'mais'],
    ok: r => r.kcal <= 30 && r.protein + r.carbs + r.fat <= 5, why: 'il sale non ha calorie' },
  { id: 'acqua', when: ['acqua'], first: true, not: ['cocco', 'tonica', 'aromatizzata', 'vitamin', 'vitamina', 'gusto', 'limone', 'pesca', 'fragola', 'frutti', 'sport', 'energy', 'zucchero', 'sciroppo', 'fiori', 'rose', 'arancio', 'ossigenata'],
    ok: r => r.kcal <= 5, why: 'l\'acqua non ha calorie' },
  { id: 'aceto', when: ['aceto'], first: true, not: ['glassa', 'crema', 'riduzione', 'condimento', 'salsa', 'sottaceti', 'patatine', 'chips', 'cipolline', 'olive'],
    ok: r => r.kcal <= 260, why: 'l\'aceto ha da 5 a 30 kcal (il balsamico fino a 250)' },
  { id: 'latte-bevanda', when: ['latte'], first: true, not: ['polvere', 'condensato', 'cioccolato', 'caffe', 'vaniglia', 'fragola', 'frullato', 'cocco', 'mandorla', 'mandorle', 'crema', 'gelato', 'biscotti', 'fette', 'merenda', 'merendina', 'tavoletta',
    'barretta', 'cereali', 'pane', 'panini', 'panino', 'formaggio', 'fermentato', 'detergente', 'corpo', 'spalmabile', 'nocciole', 'cacao', 'snack', 'budino', 'dolce', 'torta', 'crostata', 'kinder', 'fiocchi', 'macchiato', 'cappuccino', 'proteico', 'protein', 'variegato', 'gelato',
    'caramello', 'miele', 'ovetti', 'uova', 'sapone', 'avena', 'soia', 'riso', 'dessert', 'dolci', 'secco', 'fresco intero di', 'liofilizzato', 'pallina', 'gocce', 'grattugiato', 'mozzarella', 'ricotta', 'yogurt', 'kefir'],
    ok: r => r.kcal <= 110 && r.fat <= 6, why: 'il latte da bere ha da 30 a 70 kcal (fino a 100 il latte crudo intero)' },
  { id: 'succo', when: ['succo', 'succhi', 'spremuta', 'nettare'], first: true, not: ['oliva', 'olive', 'concentrato', 'sciroppo', 'polvere', 'limone per', 'caramelle', 'gelatine', 'frutta secca', 'essiccata', 'barretta', 'yogurt', 'gelato', 'aceto'],
    ok: r => r.kcal <= 90 && r.fat <= 3, why: 'un succo ha da 20 a 70 kcal per 100 ml' },
  { id: 'bibita', when: ['aranciata', 'limonata', 'chinotto', 'gassosa', 'cedrata', 'cola', 'coca cola', 'tonica', 'ginger', 'energy drink', 'te freddo', 'the freddo', 'tè freddo', 'estathe'],
    first: true, not: ['caramelle', 'gelatine', 'gelato', 'sciroppo', 'polvere', 'liofilizzato', 'biscotti', 'cioccolato', 'snack', 'torta', 'pollo', 'salsa', 'marinata', 'zenzero candito', 'radice'],
    ok: r => r.kcal <= 70 && r.protein <= 2 && r.fat <= 1, why: 'una bibita ha da 0 a 50 kcal per 100 ml' },
  { id: 'birra', when: ['birra'], first: true, not: ['lievito', 'pane', 'salsiccia', 'salsicce', 'cotto', 'stinco', 'marinato', 'cracker', 'crackers', 'taralli', 'grissini', 'brezel', 'senape', 'aceto', 'patatine', 'formaggio', 'gelatina'],
    ok: r => r.kcal <= 110 && r.fat <= 1, why: 'una birra ha da 20 a 80 kcal per 100 ml' },
  { id: 'vino', when: ['vino'], first: true, not: ['aceto', 'sugo', 'salsa', 'risotto', 'brasato', 'pere', 'biscotti', 'ciambelline', 'tozzetti', 'cantucci', 'gelatina', 'confettura', 'salame', 'cotechino', 'formaggio', 'ubriaco', 'cotto', 'sale', 'zabaione', 'castagnole'],
    ok: r => r.kcal <= 200 && r.fat <= 1 && r.protein <= 2, why: 'un vino ha da 60 a 90 kcal (fino a 170 i passiti)' },
  { id: 'frutta-fresca', when: ['mela', 'mele', 'pera', 'pere', 'banana', 'banane', 'arancia', 'arance', 'mandarini', 'clementine', 'kiwi', 'fragole', 'ciliegie', 'pesche', 'albicocche', 'uva', 'ananas', 'anguria', 'melone', 'limoni', 'pompelmo'], first: true,
    not: ['essiccata', 'essiccate', 'essiccati', 'disidratata', 'disidratate', 'disidratati', 'secca', 'secche', 'secchi', 'chips', 'croccanti', 'liofilizzata', 'liofilizzate', 'liofilizzati', 'candita', 'candite', 'sciroppo', 'succo', 'nettare', 'confettura',
      'marmellata', 'composta', 'purea', 'crema', 'torta', 'crostata', 'biscotti', 'snack', 'barretta', 'yogurt', 'gelato', 'aceto', 'cotogna', 'sidro', 'bevanda', 'tisana', 'infuso', 'te', 'caramelle', 'gelatine', 'strudel', 'polvere', 'frullato',
      'smoothie', 'mousse', 'cioccolato', 'zucchero', 'sultanina', 'sultanine', 'passa', 'uvetta', 'salsa', 'spalmare', 'zenzero', 'haribo', 'passata', 'cubetti', 'dessert', 'merenda', 'frutta', 'golden', 'annurca', 'sciroppate', 'sciroppata', 'sciroppati', 'conserva', 'senape', 'mostarda', 'pane', 'muesli', 'cereali', 'fiocchi', 'sorbetto', 'granita',
      'cannella', 'cotte', 'cotta', 'cotto', 'al forno', 'sottospirito', 'grappa', 'liquore', 'polpa', 'pezzi', 'cocktail', 'macedonia', 'spremuta', 'drink', 'gusto', 'aroma', 'aromatizzato'],
    maxWords: 2, ok: r => r.kcal <= 110 && r.fat <= 3, why: 'la frutta fresca ha da 15 a 90 kcal: se è secca, sciroppata o una confettura il nome lo deve dire' },
  { id: 'tonno', when: ['tonno'], first: true, not: ['sugo', 'salsa', 'insalata', 'pasta', 'crema', 'paté', 'pate', 'polpette', 'burger', 'piatto', 'riso', 'mousse', 'spalmabile', 'cracker', 'crackers', 'tramezzino', 'piadina', 'pizza', 'fagioli', 'cous', 'olive', 'maionese', 'mais', 'capperi', 'e', 'mediterranea'],
    maxWords: 6, ok: r => r.protein >= 12 && r.carbs <= 5, why: 'il tonno ha da 20 a 30 g di proteine (14 con l\'olio della scatola) e niente carboidrati' },
  { id: 'uova', when: ['uova', 'uovo'], first: true, not: ['pasta', 'biscotti', 'cioccolato', 'pasqua', 'sorpresa', 'maionese', 'frittata', 'albume', 'albumi', 'tuorlo', 'tuorli', 'polvere', 'kinder', 'ovetti', 'dolce', 'fettuccine', 'tagliatelle', 'tagliolini',
    'pappardelle', 'lasagne', 'gnocchi', 'spaghetti', 'chitarra', 'maltagliati', 'garganelli', 'paglia', 'fieno', 'nidi', 'all', 'alla', 'trofie', 'pici', 'strozzapreti', 'cannelloni', 'quadrucci', 'pastina', 'grattugiato', 'tortellini', 'ravioli', 'lompo', 'quaglia', 'trota', 'salmone', 'storione', 'tegamino'],
    ok: r => (r.protein >= 9 && r.carbs <= 4 && r.kcal >= 100 && r.kcal <= 200) || (r.kcal >= 400 && r.fat >= 20 && r.carbs >= 30), why: 'un uovo ha circa 13 g di proteine e 130-150 kcal' },
];

/** La famiglia (FAMILIES) a cui appartiene questo nome, o null. */
export function familyOf(name) {
  const folded = words(name);
  if (folded.length === 0) return null;
  const padded = ` ${folded.join(' ')} `;
  for (const family of FAMILIES) {
    const starts = family.when.some(term => (family.first ? padded.startsWith(` ${fold(term)} `) : padded.includes(` ${fold(term)} `)));
    if (!starts) continue;
    if (family.not && has(padded, family.not.map(fold))) continue;
    if (folded.length > (family.maxWords ?? 3)) continue;
    return family;
  }
  return null;
}

// ---------- Nomi e marche ----------

const CONNECTORS = new Set(['di', 'del', 'della', 'dei', 'delle', 'degli', 'e', 'ed', 'al', 'alla', 'allo', 'ai', 'alle', 'con', 'in', 'da', 'per', 'il', 'la', 'le', 'lo', 'un', 'una', 'gli', 'senza', 'agli', 'dal', 'dalla', 'nel', 'nella']);   // non «a», «o», «su», «sulla»: «categoria A», «Mascarpone su», «Miele di sulla»
const PACK_WORDS = /\b(?:bottiglia|bottiglie|lattina|lattine|brik|brick|tetrapak|confezione|conf|pacco|multipack|vaschetta|vaschette|busta|buste|sacchetto|barattolo|astuccio|pz|ml|cl|lt|gr|kg)\b/i;
const ENGLISH = /\b(?:with|and|chocolate|cheese|flavou?r|flavored|strawberry|peanut|butter|cookies and|original recipe|sauce|chicken|beef|pork|cream cheese|whole|wheat|rice cakes|sugar free|milk chocolate|dark chocolate|sweet|salted|roasted|baked|tomato|apple|orange juice|drink yogurt|smoked|organic)\b/i;
const ODD_CHARS = /[�­​<>{}|\\^~`]|&[a-z]+;|\?{2,}|\s[.,;:]|\.\.|[!]{2,}/u;

/** Il nome sembra tagliato? Finisce con una parola di collegamento, con un trattino o una virgola, o ha la lunghezza del taglio (60) e l'ultima parola è corta. */
export function looksTruncated(name) {
  const list = String(name).trim().split(/\s+/);
  const last = (list[list.length - 1] ?? '').toLowerCase().replace(/[^\p{L}']/gu, '');
  if (list.length > 1 && CONNECTORS.has(last)) return 'finisce con «' + last + '»';
  if (/[,;:\-–(/&]$/.test(String(name).trim())) return 'finisce con un segno di punteggiatura';                  // il «+» no: «Actimel +», «Protein+»
  if (/\b(?:d|l|dell|all|nell|sull|dall|un)'$/i.test(String(name).trim())) return 'finisce con un apostrofo';
  if (String(name).length >= 59 && last.length <= 3) return 'lungo 60 caratteri, l\'ultima parola sembra tagliata';
  return null;
}

/** Il motivo per cui il nome è sporco, o null: resti di confezione («Bottiglia ML»), caratteri strani, ripetizioni, numeri a caso. */
export function dirtyNameReason(name, brand = '') {
  const text = String(name);
  if (ODD_CHARS.test(text)) return 'caratteri strani o punteggiatura doppia';
  if (PACK_WORDS.test(text)) return `parola della confezione («${text.match(PACK_WORDS)[0]}»)`;
  if (/\b\d{5,}\b/.test(text)) return 'contiene un numero lungo (un codice?)';
  const parts = text.split(/\s[-–~|]\s/).map(squash).filter(Boolean);           // «Ciambelle al vino rosso - ciardi - ciardi», «Burger gusto pollo - Valsoia - Valsoia»
  if (parts.length > 1 && (new Set(parts).size < parts.length || (brand && parts.slice(1).includes(squash(brand))))) return 'la marca o un pezzo del nome ripetuto dopo un trattino';
  if (/^[\p{Ll}]/u.test(text)) return 'comincia con la minuscola';
  return null;
}

/** Il nome è in inglese (parole inglesi frequenti nei nomi di prodotto, e nessuna parola italiana comune)? */
export function englishName(name) {
  if (!ENGLISH.test(name)) return false;
  return !/\b(?:di|con|al|alla|alle|allo|ai|e|gusto|senza|pomodoro|formaggio|cioccolato|latte|fragola|pollo|biscotti|salsa)\b/i.test(name);
}

const GENERIC_BRANDS = new Set(['pasta', 'pane', 'formaggio', 'formaggi', 'vino', 'olio', 'acqua', 'biologico', 'biologica', 'organic', 'senza marca', 'generico', 'generica', 'nessuna', 'italia', 'italy', 'made in italy',
  'dop', 'igp', 'doc', 'docg', 'vegan', 'vegano', 'gluten free', 'senza glutine', 'artigianale', 'fatto in casa', 'casa', 'nostrano', 'marca', 'brand', 'private label', 'supermercato', 'mozzarella', 'ricotta', 'salame', 'prosciutto',
  'frutta', 'verdura', 'carne', 'pesce', 'uova', 'biscotti', 'cioccolato', 'caffe', 'te', 'tisana', 'birra', 'succo', 'gelato', 'pizza', 'riso', 'farina', 'zucchero', 'sale', 'aceto']);

const distanceAtMostOne = (a, b) => {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
};

// ---------- Il controllo del dizionario grande ----------

const finding = (check, row, detail, extra = {}) => ({ check, code: row.code, name: row.name, brand: row.brand, kcal: row.kcal, protein: row.protein, carbs: row.carbs, fat: row.fat, detail, proposal: '', auto: false, ...extra });
const median = values => { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.floor((sorted.length - 1) / 2)]; };
const isHidden = row => String(row.flags ?? '').includes('d');
const closeKcal = (a, b) => Math.abs(a - b) <= 0.1 * Math.max(a, b) + 5;

/**
 * I doppioni sicuri: stessa marca (brandKey), stesso nome a meno di spazi, trattini, apostrofi e accenti («Coca cola», «Coca-Cola», «Cocacola»), kcal entro il 10% (più 5).
 * È la regola dei doppioni della pulizia (tidyRows), con il nome senza spazi: si tiene la riga più rilevante (la prima). Righe nascoste (flag "d") escluse: sono già trattate.
 * Restituisce le posizioni da togliere con la posizione della riga che resta.
 * @returns {Map<number, number>}
 */
export function looseDuplicates(rows) {
  const kept = new Map();                                       // nome senza spazi | marca -> posizioni tenute
  const found = new Map();
  rows.forEach((row, i) => {
    if (String(row.flags ?? '').includes('d')) return;
    const key = `${squash(row.name)}|${squash(row.brand)}`;
    const same = kept.get(key);
    const twin = same?.find(j => closeKcal(rows[j].kcal, row.kcal));
    if (twin !== undefined) { found.set(i, twin); return; }
    if (same) same.push(i); else kept.set(key, [i]);
  });
  return found;
}

/** Tutti i rilievi sulle righe del dizionario grande (già lette con parseDictionary). `portionFor` = portionFor di src/data/portions.js: la porzione che l'app propone. */
export function auditDictionary(rows, { portionFor = null } = {}) {
  const out = [];
  // Codici
  for (const row of rows) {
    const valid = hasValidCheckDigit(row.code);
    if (!valid && row.code.length === 8 && /^[012]/.test(row.code)) out.push(finding('codice-troncato', row, `codice ${row.code}`));
    else if (!valid) out.push(finding('codice-cifra-controllo', row, `codice ${row.code}`));
    else if (isInStoreCode(row.code)) out.push(finding('codice-uso-interno', row, `codice ${row.code}`));
  }
  // Valori, riga per riga
  for (const row of rows) {
    const sum = row.protein + row.carbs + row.fat;
    if (sum > 100) out.push(finding('valori-macro-oltre-100', row, `P+C+G = ${Math.round(sum * 10) / 10} g`));
    if (row.kcal === 0 && !zeroIsNormal(row.name)) out.push(finding('valori-kcal-zero', row, '0 kcal'));
    const family = familyOf(row.name);
    if (family && !family.ok(row)) out.push(finding('valori-categoria', row, `${family.id}: ${family.why}`));
    if (row.serving > 0 && (!portionFor || portionFor(row)?.grams === row.serving)) {         // solo se l'app la propone davvero (portions.js preferisce la tipica a una porzione enorme)
      const portionKcal = (row.serving * row.kcal) / 100;
      if (row.serving > 400 || (row.serving >= 100 && row.kcal >= 400 && !/\b(?:pizza|pizze|panino|piatto|piadina|focaccia)\b/i.test(row.name))) out.push(finding('porzione-sospetta', row, `porzione ${row.serving} g = ${Math.round(portionKcal)} kcal`));
    }
  }
  // Valori, riga contro gruppo (stesso nome senza spazi): soglie più larghe di suspiciousRows, solo da controllare
  const groups = new Map();
  rows.forEach((row, i) => { const key = squash(row.name); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(i); });
  for (const positions of groups.values()) {
    if (positions.length < 5) continue;
    const visible = i => !isHidden(rows[i]);                                    // una riga già nascosta (resta solo per il codice a barre) non si segnala di nuovo
    const mid = median(positions.map(i => rows[i].kcal));
    for (const i of positions) {
      const { kcal } = rows[i];
      if (visible(i) && (kcal < 0.5 * mid || kcal > 1.5 * mid) && Math.abs(kcal - mid) >= 60 && !/\b(?:light|zero|leggero|leggera|magro|magra|proteic|protein)/i.test(rows[i].name)) {
        out.push(finding('valori-gruppo-lontani', rows[i], `${kcal} kcal, mediana di ${positions.length} righe con questo nome: ${mid}`));
      }
    }
  }
  // Doppioni
  for (const [i, j] of looseDuplicates(rows)) {
    out.push(finding('doppione-sicuro', rows[i], `uguale a ${rows[j].code} «${rows[j].name}» (${rows[j].kcal} kcal)`, { auto: true, keep: rows[j].code }));
  }
  const byBrand = new Map();
  rows.forEach((row, i) => { if (!row.brand || String(row.flags).includes('d')) return; const key = squash(row.brand); if (!byBrand.has(key)) byBrand.set(key, []); byBrand.get(key).push(i); });
  for (const positions of byBrand.values()) {
    const byValues = new Map();
    for (const i of positions) {
      const r = rows[i];
      const key = `${r.kcal}|${r.protein}|${r.carbs}|${r.fat}`;
      if (!byValues.has(key)) byValues.set(key, []);
      byValues.get(key).push(i);
    }
    for (const same of byValues.values()) {
      if (same.length < 2 || rows[same[0]].kcal === 0) continue;
      for (let a = 0; a < same.length; a++) {
        for (let b = a + 1; b < same.length; b++) {
          const first = rows[same[a]], second = rows[same[b]];
          const fa = ` ${words(first.name).join(' ')} `, fb = ` ${words(second.name).join(' ')} `;
          if (fa === fb) continue;                                                // stesso nome: lo prende looseDuplicates (o è la stessa riga scritta uguale)
          const extra = Math.abs(fa.trim().split(' ').length - fb.trim().split(' ').length);
          if ((fa.includes(fb) || fb.includes(fa)) && extra <= 2) {
            out.push(finding('doppione-stessi-valori', second, `stessi valori di ${first.code} «${first.name}»`, { keep: first.code }));
            break;
          }
        }
      }
    }
  }
  const byNameBrand = new Map();
  rows.forEach((row, i) => { const key = `${squash(row.name)}|${squash(row.brand)}`; if (!byNameBrand.has(key)) byNameBrand.set(key, []); byNameBrand.get(key).push(i); });
  for (const positions of byNameBrand.values()) {
    if (positions.length < 2) continue;
    const ref = rows[positions[0]];
    for (const i of positions.slice(1)) {
      const r = rows[i];
      if (!isHidden(r) && !closeKcal(r.kcal, ref.kcal) && Math.abs(r.kcal - ref.kcal) > 0.4 * Math.max(r.kcal, ref.kcal)) out.push(finding('doppione-valori-diversi', r, `${r.kcal} kcal; ${ref.code} con lo stesso nome e marca ne ha ${ref.kcal}`));
    }
  }
  // Nomi e marche
  const brandCounts = new Map();
  for (const row of rows) if (row.brand) brandCounts.set(row.brand, (brandCounts.get(row.brand) ?? 0) + 1);
  for (const row of rows) {
    const cut = looksTruncated(row.name);
    if (cut) out.push(finding('nome-troncato', row, cut));
    const dirty = dirtyNameReason(row.name, row.brand);
    if (dirty) out.push(finding('nome-sporco', row, dirty));
    if (englishName(row.name)) out.push(finding('nome-straniero', row, 'parole inglesi'));
    if (!isHidden(row) && row.brand && squash(row.name) === squash(row.brand) && (brandCounts.get(row.brand) ?? 0) >= 3) out.push(finding('nome-uguale-marca', row, `nome = marca, che ha ${brandCounts.get(row.brand)} prodotti`));
    if (row.brand.length >= 22 && /(?:^|\s)(?:\S{1,2}|di|del|della|dei|e|con|per)$/i.test(row.brand)) out.push(finding('marca-troncata', row, `«${row.brand}»`));
    if (row.brand && GENERIC_BRANDS.has(fold(row.brand))) out.push(finding('marca-generica', row, `«${row.brand}»`));
  }
  const brands = [...brandCounts].filter(([brand]) => squash(brand).length >= 6).sort((a, b) => b[1] - a[1]);
  const byLength = new Map();
  for (const entry of brands) { const n = squash(entry[0]).length; if (!byLength.has(n)) byLength.set(n, []); byLength.get(n).push(entry); }
  const seen = new Set();
  for (const [brand, count] of brands) {
    const key = squash(brand);
    for (const n of [key.length - 1, key.length, key.length + 1]) {
      for (const [other, otherCount] of byLength.get(n) ?? []) {
        if (other === brand || otherCount > count || seen.has(other) || squash(other) === key) continue;
        if (otherCount === count && other < brand) continue;
        if (count >= 4 * otherCount && otherCount <= 3 && distanceAtMostOne(key, squash(other)) && !/\d/.test(key + squash(other))) {
          seen.add(other);
          const row = rows.find(r => r.brand === other);
          out.push(finding('marca-simile', row, `«${other}» (${otherCount} prodotti) come «${brand}» (${count})`, { into: brand }));
        }
      }
    }
  }
  return out;
}

// ---------- Bevande ----------

const DRINK_WORDS = ['acqua', 'succo', 'succhi', 'spremuta', 'nettare', 'bibita', 'aranciata', 'limonata', 'chinotto', 'gassosa', 'cedrata', 'cola', 'tonica', 'birra', 'vino', 'spumante', 'prosecco', 'bevanda', 'drink', 'kefir',
  'latte intero', 'latte parzialmente', 'latte scremato', 'latte fresco', 'latte uht', 'latte senza lattosio', 'latte microfiltrato', 'latte alta digeribilita',
  'smoothie', 'frullato', 'te freddo', 'the freddo', 'estathe', 'energy drink', 'kombucha', 'sidro', 'aperitivo', 'liquore', 'vodka', 'gin', 'rum', 'whisky', 'tonic', 'soda', 'bitter', 'spritz', 'lambrusco',
  'yogurt da bere', 'yogurt bevibile', 'caffe freddo', 'cappuccino freddo', 'gatorade', 'powerade', 'red bull', 'monster', 'isotonica', 'isotonico'];
const NOT_DRINK = ['polvere', 'solubile', 'liofilizzato', 'caramelle', 'gelatine', 'gelato', 'biscotti', 'cioccolato al latte', 'cioccolatini', 'torta', 'crostata', 'pane', 'panini', 'snack', 'barretta', 'cereali', 'sugo', 'salsa',
  'aceto', 'risotto', 'brasato', 'ciambelline', 'tozzetti', 'cantucci', 'fette', 'crema', 'spalmabile', 'formaggio', 'mozzarella', 'cracker', 'crackers', 'taralli', 'salame', 'gocce', 'condensato', 'stinco', 'lievito', 'senape', 'marinata',
  'merenda', 'merendina', 'budino', 'dessert', 'kinder', 'tavoletta', 'praline', 'confettura', 'marmellata', 'glassa', 'pasta', 'sale', 'zucchero', 'farina', 'concentrato', 'dado', 'brodo granulare', 'preparato', 'fiocchi', 'muesli',
  'pralina', 'uova', 'ovetto', 'wafer', 'merendine', 'cubetti', 'frutta secca', 'essiccata', 'cocco rapè', 'sapone', 'detergente', 'pollo', 'carne', 'pesce', 'patatine'];

/** Il nome dice che è una bevanda (da misurare in ml)? Solo parole che lo dicono senza dubbi, con le eccezioni dei prodotti che le contengono. */
export function looksLikeDrink(name, kcal) {
  const padded = ` ${words(name).join(' ')} `;
  if (!DRINK_WORDS.some(word => padded.includes(` ${fold(word)} `))) return false;
  if (NOT_DRINK.some(word => padded.includes(` ${fold(word)} `))) return false;
  return kcal <= 400;                                           // oltre sono sciroppi densi o polveri
}

/** Le bevande che l'app misurerebbe in grammi: `portionOf(nome, kcal)` è la porzione tipica (portions.js), e una bevanda ha «1 bicchiere», «1 bottiglia» o «1 calice». */
export function auditDrinks(rows, portionOf) {
  const out = [];
  const drinkLabels = new Set(['1 bicchiere', '1 bottiglia', '1 calice']);
  for (const row of rows) {
    if (!looksLikeDrink(row.name, row.kcal)) continue;
    const portion = portionOf(row.name, row.kcal);
    if (!portion || !drinkLabels.has(portion.label)) out.push(finding('bevanda-in-grammi', row, portion ? `porzione «${portion.label}» ${portion.grams} g` : 'nessuna porzione tipica: 100 g'));
  }
  return out;
}

// ---------- Il dizionario curato e i sinonimi ----------

const curatedFinding = (check, food, detail) => ({ check, code: food.id, name: food.name, brand: '', kcal: food.per100g?.kcal ?? '', protein: food.per100g?.protein ?? '', carbs: food.per100g?.carbs ?? '',
  fat: food.per100g?.fat ?? '', detail, proposal: '', auto: false });

/**
 * I rilievi sul dizionario curato. `foods` = FOODS (con i gruppi), `flat` = flatFoods(FOODS) (le voci registrabili, con il nome «Gruppo (Tipo)»),
 * `bigRows` = le righe del dizionario grande (per confrontare i valori e i sinonimi), `mismatches(per100g)` = extendedMismatches di nutrition.js.
 */
export function auditCurated(foods, flat, bigRows, mismatches) {
  const out = [];
  const ids = new Map(), names = new Map();
  for (const food of flat) {
    ids.set(food.id, (ids.get(food.id) ?? 0) + 1);
    const key = squash(food.name);
    if (!names.has(key)) names.set(key, []);
    names.get(key).push(food);
  }
  for (const [id, count] of ids) if (count > 1) out.push(curatedFinding('curato-doppione', flat.find(food => food.id === id), `id «${id}» usato ${count} volte`));
  for (const same of names.values()) if (same.length > 1) out.push(curatedFinding('curato-doppione', same[1], `stesso nome di «${same[0].id}»`));

  // Sinonimi: chi li usa (la voce o il gruppo), e se coincidono con nomi di altre voci
  const owners = new Map();
  const nameOwners = new Map();
  for (const food of foods) {
    nameOwners.set(fold(food.name), food);
    for (const variant of food.variants ?? []) nameOwners.set(fold(`${food.name} ${variant.label}`), food);
  }
  const addAlias = (alias, food) => { const key = fold(alias); if (!owners.has(key)) owners.set(key, new Set()); owners.get(key).add(food); };
  for (const food of foods) {
    for (const alias of food.aliases ?? []) addAlias(alias, food);
    for (const variant of food.variants ?? []) for (const alias of variant.aliases ?? []) addAlias(alias, food);
  }
  for (const [alias, users] of owners) {
    const list = [...users];
    if (list.length > 1) out.push(curatedFinding('curato-sinonimo-conteso', list[1], `«${alias}» è sinonimo di ${list.map(food => `«${food.name}»`).join(' e ')}`));
    for (const food of list) {
      const named = nameOwners.get(alias);
      if (named === food && (food.variants ?? []).length === 0) out.push(curatedFinding('curato-sinonimo-inutile', food, `«${alias}» è già il nome della voce`));
      else if (named && named !== food) out.push(curatedFinding('curato-sinonimo-inutile', food, `«${alias}» è il nome di un'altra voce («${named.name}»)`));
    }
  }

  // Valori della voce
  for (const food of flat) {
    const p = food.per100g;
    if (!p) continue;
    const expected = atwater(p);
    const sum = p.protein + p.carbs + p.fat;
    const reasons = [];
    if (sum > 100.5) reasons.push(`P+C+G = ${sum} g`);
    if (!food.alcohol && Math.abs(expected - p.kcal) > 0.2 * Math.max(expected, p.kcal) + 10) reasons.push(`${p.kcal} kcal contro ${Math.round(expected)} di 4P+4C+9G`);
    if (food.alcohol && p.kcal < expected) reasons.push('alcolico con meno kcal dei macro');
    const wrong = mismatches(p);
    if (wrong.length) reasons.push(`valori facoltativi che non tornano: ${wrong.join(', ')}`);
    if (reasons.length) out.push(curatedFinding('curato-valori', food, reasons.join('; ')));
    for (const portion of food.portions ?? []) {
      const kcal = (portion.grams * p.kcal) / 100;
      if (portion.grams < 1 || portion.grams > 1000 || kcal > 1500) out.push(curatedFinding('curato-porzione', food, `«${portion.label}» = ${portion.grams} g, ${Math.round(kcal)} kcal`));
    }
  }

  // Voce curata contro i prodotti con lo stesso nome; sinonimi contro i prodotti che portano quel nome
  const bigByName = new Map();
  for (const row of bigRows) {
    const key = squash(row.name);
    if (!bigByName.has(key)) bigByName.set(key, []);
    bigByName.get(key).push(row.kcal);
  }
  const far = (a, b) => Math.abs(a - b) > 0.4 * Math.max(a, b) && Math.abs(a - b) >= 60;
  for (const food of flat) {
    const kcal = food.per100g?.kcal;
    const products = bigByName.get(squash(food.name));
    if (kcal === undefined || !products || products.length < 5) continue;
    const mid = median(products);
    if (far(kcal, mid)) out.push(curatedFinding('curato-vs-prodotti', food, `${kcal} kcal; mediana di ${products.length} prodotti «${food.name}»: ${mid}`));
  }
  for (const [alias, users] of owners) {
    const products = bigByName.get(alias.replace(/ /g, ''));
    if (!products || products.length < 5) continue;
    const mid = median(products);
    for (const food of users) {
      const kcals = [food.per100g?.kcal, ...(food.variants ?? []).map(variant => variant.per100g.kcal)].filter(value => value !== undefined);
      if (kcals.length && kcals.every(kcal => far(kcal, mid))) out.push(curatedFinding('curato-sinonimo-lontano', food, `«${alias}»: ${kcals.join('/')} kcal nella voce, mediana di ${products.length} prodotti con quel nome: ${mid}`));
    }
  }
  return out;
}

// ---------- Rapporto ----------

/** Conteggi per controllo, nell'ordine di CHECKS: [{ check, group, title, count, auto }]. */
export function summarize(findings) {
  const counts = new Map(Object.keys(CHECKS).map(key => [key, { count: 0, auto: 0 }]));
  for (const item of findings) { const entry = counts.get(item.check); entry.count++; if (item.auto) entry.auto++; }
  return Object.entries(CHECKS).map(([check, info]) => ({ check, group: info.group, title: info.title, ...counts.get(check) }));
}

/** Il file dei rilievi (TSV, si apre con Excel): una riga per rilievo, con la proposta e una colonna «approva» da riempire con sì o no. */
export function formatFindings(findings) {
  const cell = value => String(value ?? '').replace(/[\t\r\n]+/g, ' ');
  const header = ['controllo', 'automatico', 'codice o id', 'nome', 'marca', 'kcal', 'proteine', 'carboidrati', 'grassi', 'dettaglio', 'proposta', 'approva'];
  const lines = findings.map(item => [item.check, item.auto ? 'sì' : 'no', item.code, item.name, item.brand, item.kcal, item.protein, item.carbs, item.fat, item.detail,
    item.proposal || CHECKS[item.check].proposal, ''].map(cell).join('\t'));
  return `${header.join('\t')}\n${lines.map(line => `${line}\n`).join('')}`;
}

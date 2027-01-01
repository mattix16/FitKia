// Porzioni tipiche dei prodotti di marca (PURA: niente DOM, niente storage). L'83% dei prodotti del dizionario grande non ha una porzione scritta sulla confezione e il «+»
// proponeva 100 g: per le fette biscottate sono circa 11 fette, per la pasta più di una porzione e mezza. Qui, per le famiglie che si riconoscono dal nome (e dalle kcal per 100 g,
// che distinguono la pasta secca da quella cotta), la porzione che si mangia di solito; per il resto non si indovina nulla e resta 100 g.
// I valori sono le porzioni comuni (quelle dei LARN, i livelli di assunzione di riferimento italiani, e delle confezioni): una stima per chi non ha di meglio, non una misura:
// il pannello dei grammi permette di cambiarla. La riga la chiama «1 porzione», come la porzione scritta sulla confezione e quella degli alimenti curati (2026-12-08:
// prima diceva «Porzione tipica», e tre modi di scrivere la stessa cosa nello stesso elenco confondevano).
import { wordsOf } from './searchText.js';

// Parole che fanno di un nome un piatto, un dolce o un condimento invece del prodotto cercato ("Pasta sfoglia" non è pasta, "Pizza mozzarella" non è mozzarella).
const DISH = ['pizza', 'pizze', 'torta', 'torte', 'crostata', 'crostate', 'sfoglia', 'sfoglie', 'tramezzino', 'tramezzini', 'toast', 'sandwich', 'panino', 'panini', 'piadina', 'insalata', 'sugo', 'sughi', 'salsa',
  'ripieno', 'ripiena', 'ripieni', 'gelato', 'gelati', 'budino', 'budini', 'pate', 'crema'];

const rule = (terms, grams, options = {}) => ({ terms, grams, ...options });

/** Il nome di una porzione senza un nome suo (non è «1 vasetto» né «1 bicchiere»): lo stesso per la porzione della confezione e per quella tipica. */
export const PORTION_LABEL = '1 porzione';

/**
 * Le regole, in ordine: la prima che vale decide.
 * `terms`: parole (o frasi di parole di fila) del nome, ne basta una; `first`: deve essere la prima parola; `with`: ne serve anche una di queste;
 * `not`: parole che escludono; `kcal`: intervallo di kcal per 100 g; `label`: il nome della porzione (di norma PORTION_LABEL, «1 porzione»);
 * `state`: di che peso parla l'etichetta, per le famiglie in cui le kcal lo dicono (pasta e legumi secchi 'raw', legumi in scatola 'drained'; vedi foodState.js).
 */
const RULES = [
  // Pasta e cereali: la pasta secca si riconosce dalle kcal (300-400), la cotta o fresca ne ha molte meno.
  rule(['tortellini', 'tortelli', 'tortelloni', 'ravioli', 'raviolini', 'agnolotti', 'cappelletti', 'cappellacci', 'anolini', 'casoncelli', 'pansotti', 'culurgiones', 'plin'], 125, { state: 'raw', not: ['sugo', 'brodo', 'zuppa'] }),
  rule(['gnocchi', 'gnocchetti'], 150, { state: 'raw', not: ['sugo', 'salsa'] }),
  rule(['pasta', 'spaghetti', 'spaghettoni', 'spaghetto', 'penne', 'pennette', 'fusilli', 'fusilloni', 'rigatoni', 'mezzi rigatoni', 'farfalle', 'maccheroni', 'mezze maniche', 'linguine', 'bucatini', 'paccheri', 'orecchiette',
    'conchiglie', 'conchigliette', 'ditalini', 'tagliatelle', 'tagliolini', 'casarecce', 'trofie', 'fettuccine', 'gemelli', 'cavatappi', 'tortiglioni', 'sedanini', 'vermicelli', 'capellini', 'strozzapreti', 'pappardelle', 'pastina', 'stelline'], 80,
  { state: 'raw', kcal: [300, 400], not: [...DISH, 'frolla', 'brisee', 'mandorle', 'nocciole', 'pistacchio', 'acciughe', 'condimento', 'biscotti', 'lievito', 'madre', 'pane', 'dado', 'zuppa', 'minestra'] }),
  rule(['riso', 'farro', 'couscous', 'cous cous', 'quinoa', 'bulgur', 'miglio', 'orzo perlato', 'orzo', 'kamut', 'grano saraceno'], 80,
    { state: 'raw', kcal: [300, 400], not: [...DISH, 'soffiato', 'soffiati', 'latte', 'bevanda', 'farina', 'cracker', 'crackers', 'gallette', 'biscotti', 'cotto', 'pronto', 'solubile', 'tostato', 'caffe', 'espresso', 'istantaneo', 'macinato', 'capsule', 'cialde', 'cereali', 'fiocchi',
      'fette', 'fetta', 'malto', 'zuppa', 'minestra'] }),
  // Panetteria e dolci da colazione
  rule(['fette biscottate', 'fetta biscottata', 'fette malto', 'fette integrali', 'fette dorate', 'fette croccanti', 'fette cereali'], 30, { kcal: [300, 450] }),
  rule(['biscotti', 'biscotto', 'frollini', 'frollino', 'cookies', 'cookie', 'wafer', 'savoiardi', 'pavesini', 'gocciole'], 30, { kcal: [350, 600], not: ['gelato', 'gelati', 'yogurt?'] }),
  rule(['crackers', 'cracker', 'grissini', 'grissino', 'taralli', 'tarallo', 'gallette', 'galletta', 'schiacciatine', 'schiacciatina'], 30, { kcal: [330, 520] }),
  rule(['barretta', 'barrette'], 30, { kcal: [300, 600] }),
  rule(['cereali', 'muesli', 'corn flakes', 'cornflakes', 'granola', 'fiocchi'], 30, { kcal: [300, 500], not: ['latte', 'bevanda', 'yogurt'] }),
  rule(['merendina', 'merendine', 'plumcake', 'brioche', 'cornetto', 'cornetti', 'croissant', 'muffin', 'tortina', 'tortine', 'ciambella', 'ciambelle', 'bombolone', 'krapfen', 'girella', 'girelle'], 40, { kcal: [300, 500], not: ['gelato', 'gelati'] }),
  rule(['pane', 'pancarre', 'pan carre', 'baguette', 'ciabatta', 'rosetta', 'michetta', 'filone', 'bauletto', 'panino al latte', 'panini al latte', 'panino integrale', 'panini integrali'], 50,
    { kcal: [200, 350], not: ['grattugiato', 'grattato', 'pangrattato', 'pizza', 'tramezzino', 'tramezzini', 'toast', 'imbottito', 'ripieno', 'salame', 'prosciutto', 'formaggio', 'sfoglia'] }),
  rule(['piadina', 'piadine', 'focaccia', 'focacce'], 80, { kcal: [200, 400], not: ['ripiena', 'ripieno', 'prosciutto', 'formaggio'] }),
  rule(['panettone', 'pandoro', 'colomba'], 80, { kcal: [330, 450], not: ['gelato', 'gelati', 'crema', 'liquore'] }),                       // una fetta
  // Latticini e uova
  rule(['yogurt', 'yoghurt', 'yogurth'], 125, { kcal: [20, 200], label: '1 vasetto', not: ['bevibile', 'bere', 'drink', 'gelato', 'gelati', 'barretta', 'cereali', 'muesli', 'biscotti', 'torta', 'salsa', 'condimento', 'merendina', 'merendine', 'budino'] }),
  rule(['latte'], 200, { first: true, kcal: [20, 80], label: '1 bicchiere', not: ['polvere', 'condensato', 'cioccolato', 'caffe', 'vaniglia', 'fragola', 'frullato'] }),
  rule(['bevanda', 'drink'], 200, { with: ['soia', 'avena', 'mandorla', 'mandorle', 'riso', 'cocco', 'nocciola', 'kamut', 'farro', 'canapa', 'piselli', 'anacardi'], kcal: [5, 80], label: '1 bicchiere' }),
  rule(['mozzarella', 'mozzarelle', 'burrata'], 125, { kcal: [150, 350], not: [...DISH, 'grattugiata', 'filante', 'bocconcini', 'ciliegine', 'nodini', 'perle'] }),
  rule(['grattugiato', 'grattugiata'], 10, { with: ['parmigiano', 'grana', 'pecorino', 'formaggio', 'formaggi'], label: '1 cucchiaio' }),
  rule(['spalmabile', 'spalmabili', 'philadelphia', 'formaggino', 'formaggini', 'sottilette'], 30, { kcal: [100, 380], not: ['cioccolato', 'nocciole', 'cacao', 'pistacchio', 'marmellata'] }),
  rule(['parmigiano', 'grana', 'pecorino', 'asiago', 'fontina', 'emmental', 'emmentaler', 'provolone', 'gorgonzola', 'taleggio', 'caciocavallo', 'groviera', 'gruviera', 'gouda', 'cheddar', 'scamorza', 'edamer', 'montasio', 'formaggio', 'formaggi'], 50,
    { kcal: [200, 480], not: [...DISH, 'cracker', 'crackers', 'patatine', 'snack', 'gnocchi', 'tortellini', 'ravioli', 'pasta', 'risotto', 'burger', 'wurstel'] }),
  rule(['uova', 'uovo'], 60, { kcal: [120, 170], label: '1 uovo', not: ['pasta', 'biscotti', 'cioccolato', 'pasqua', 'sorpresa', 'maionese', 'frittata'] }),
  // Salumi, pesce in scatola, frutta secca, legumi
  rule(['prosciutto', 'salame', 'mortadella', 'bresaola', 'speck', 'coppa', 'pancetta', 'affettato', 'affettati', 'culatello', 'soppressata', 'lardo', 'guanciale'], 50,
    { kcal: [100, 500], not: [...DISH, 'gnocchi', 'tortellini', 'ravioli', 'pasta', 'risotto', 'burger', 'cracker', 'crackers', 'patatine', 'snack'] }),
  rule(['tonno', 'sgombro', 'sgombri'], 80, { kcal: [80, 320], not: [...DISH, 'pasta', 'riso', 'tortellini', 'ravioli', 'burger', 'polpette'] }),
  rule(['salmone affumicato', 'trota affumicata', 'pesce spada affumicato'], 50, { kcal: [100, 300] }),
  rule(['merluzzo', 'salmone', 'platessa', 'nasello', 'persico', 'trota', 'orata', 'branzino', 'spigola', 'cernia', 'pangasio', 'tilapia', 'sogliola', 'halibut'], 150,
    { kcal: [60, 260], not: [...DISH, 'affumicato', 'affumicata', 'pasta', 'riso', 'tortellini', 'ravioli', 'burger', 'polpette', 'bastoncini', 'crocchette', 'paté', 'scatola', 'sott'] }),
  rule(['noci', 'mandorle', 'nocciole', 'arachidi', 'pistacchi', 'anacardi', 'pinoli', 'noccioline', 'frutta secca', 'semi'], 30,
    { kcal: [400, 750], not: [...DISH, 'burro', 'cioccolato', 'torrone', 'biscotti', 'farina', 'latte', 'olio', 'tavoletta', 'barretta', 'pasta', 'spalmabile', 'dragee', 'ricoperti', 'cacao', 'pesto', 'cereali'] }),
  rule(['lenticchie', 'lenticchia', 'ceci', 'fagioli', 'piselli', 'fave', 'borlotti', 'cannellini', 'cicerchie'], 50,
    { state: 'raw', kcal: [250, 400], not: [...DISH, 'pasta', 'farina', 'zuppa', 'minestra', 'hummus', 'burger', 'polpette', 'snack', 'chips', 'cracker', 'crackers'] }),
  rule(['lenticchie', 'lenticchia', 'ceci', 'fagioli', 'piselli', 'fave', 'borlotti', 'cannellini', 'cicerchie'], 150,
    { state: 'drained', kcal: [50, 180], not: [...DISH, 'pasta', 'farina', 'zuppa', 'minestra', 'hummus', 'burger', 'polpette', 'snack', 'chips', 'cracker', 'crackers'] }),
  // Dolci, snack e condimenti: poche decine di grammi
  rule(['cioccolato', 'fondente', 'tavoletta'], 25,
    { kcal: [450, 650], not: ['crema', 'spalmabile', 'bevanda', 'biscotti', 'torta', 'gelato', 'uova', 'budino', 'mousse', 'barretta', 'wafer', 'cereali', 'granella', 'caffe', 'cappuccino'] }),
  rule(['patatine', 'chips', 'pringles', 'popcorn', 'tortilla', 'nachos', 'snack'], 30, { kcal: [350, 600], not: ['fritte', 'surgelate', 'forno', 'proteico', 'proteica', 'protein', 'dolce', 'cioccolato'] }),
  rule(['olio'], 10, { kcal: [750, 920], label: '1 cucchiaio' }),
  rule(['burro', 'margarina'], 10, { kcal: [550, 800], label: '1 cucchiaio', not: ['arachidi', 'cacao', 'karite', 'mandorle', 'noci'] }),
  rule(['crema'], 15, { with: ['nocciole', 'nocciola', 'cacao', 'cioccolato', 'spalmabile', 'pistacchio'], kcal: [400, 650], label: '1 cucchiaio' }),
  rule(['miele', 'marmellata', 'confettura', 'composta'], 20, { kcal: [100, 420], label: '1 cucchiaio', not: ['biscotti', 'yogurt', 'cereali', 'barretta', 'torta', 'crostata', 'plumcake', 'merendina', 'merendine', 'fette', 'frollini', 'muesli', 'pane', 'tisana', 'tè', 'te'] }),
  rule(['maionese', 'ketchup', 'senape'], 15, { label: '1 cucchiaio', not: ['patatine', 'snack', 'panino', 'tramezzino'] }),
  rule(['pesto'], 30, { kcal: [250, 600], not: [...DISH, 'pasta', 'tortellini', 'gnocchi', 'ravioli', 'cracker', 'crackers'] }),
  // Piatti e bevande
  rule(['zuppa', 'minestra', 'minestrone', 'vellutata', 'passato'], 250, { kcal: [15, 130], not: ['dado', 'granulare', 'preparato', 'polvere', 'istantaneo', 'pomodoro', 'pelati'] }),
  rule(['succo', 'succhi', 'bibita', 'aranciata', 'limonata', 'cola', 'chinotto', 'tonica', 'gassosa', 'tè freddo', 'the freddo',
    'soda', 'oransoda', 'tonic', 'fanta', 'sprite', 'pepsi', 'gatorade', 'powerade', 'monster', 'red bull', 'isotonica', 'isotonico'], 200,
    { kcal: [0, 80], label: '1 bicchiere', not: ['concentrato', 'sciroppo', 'polvere', 'gelato', 'yogurt', 'budino', 'caramelle', 'granita', 'sorbetto'] }),
  // Bevande che le regole qui sopra non riconoscono (2026-12-09, dal controllo a tappeto del dataset): kefir, nettari, spremute, latte di marca, smoothie, kombucha...
  // Un bicchiere da 200: con la porzione da bere l'app le misura in ml (vedi bigDictionary.js).
  rule(['kefir', 'nettare', 'nettari', 'spremuta', 'spremute', 'smoothie', 'kombucha', 'cedrata', 'bevanda', 'bevande', 'drink', 'frullato', 'acqua', 'energy drink', 'te freddo', 'estathe',
    'latte intero', 'latte parzialmente', 'latte scremato', 'latte fresco', 'latte uht', 'latte senza lattosio', 'latte microfiltrato', 'latte alta digeribilita', 'yogurt da bere', 'yogurt bevibile'], 200,
  { kcal: [0, 120], label: '1 bicchiere', not: ['mousse', 'gelato', 'gelati', 'polvere', 'solubile', 'caramelle', 'gelatine', 'budino', 'farina', 'biscotti', 'cracker', 'crackers', 'pane', 'formaggio', 'sciroppo', 'concentrato',
    'dado', 'brodo', 'sale', 'pesce', 'tonno', 'pollo', 'verdure', 'zuppa', 'minestra', 'sugo', 'salsa', 'conserva', 'naturale al', 'olive', 'carciofi', 'ceci', 'fagioli', 'mais', 'lenticchie'] }),
  rule(['birra'], 330, { kcal: [10, 100], label: '1 bottiglia', not: ['panettone', 'pane', 'grissini'] }),   // da 10 kcal: anche la birra analcolica
  rule(['vino'], 125, { kcal: [50, 120], label: '1 calice', not: ['aceto', 'sugo', 'salsa', 'risotto'] }),
  // Aperitivi e spumanti (2026-12-10, dal controllo a tappeto): un calice, quindi ml.
  rule(['bitter', 'aperitivo analcolico', 'spritz', 'prosecco', 'spumante', 'moscato', 'franciacorta'], 125,
    { kcal: [0, 120], label: '1 calice', not: ['panettone', 'pandoro', 'gelatina', 'olive', 'snack', 'wurstel', 'grissini', 'mix'] }),
];

const hasTerm = (padded, term) => padded.includes(` ${term} `);

/** La prima regola che vale per un prodotto con questo nome e queste kcal per 100 g, oppure null. */
function familyOf(name, kcal) {
  const words = wordsOf(name);
  if (words.length === 0) return null;
  const padded = ` ${words.join(' ')} `;
  return RULES.find(candidate => (!candidate.kcal || (kcal >= candidate.kcal[0] && kcal <= candidate.kcal[1]))
    && candidate.terms.some(term => (candidate.first ? padded.startsWith(` ${term} `) : hasTerm(padded, term)))
    && (!candidate.with || candidate.with.some(term => hasTerm(padded, term)))
    && !candidate.not?.some(term => hasTerm(padded, term))) ?? null;
}

/**
 * La porzione che si mangia di solito di un prodotto con questo nome e queste kcal per 100 g, oppure null se non si riconosce una famiglia (e allora resta 100 g).
 * @returns {{ grams: number, label: string } | null}
 */
export function typicalPortion(name, kcal) {
  const family = familyOf(name, kcal);
  return family ? { grams: family.grams, label: family.label ?? PORTION_LABEL } : null;
}

/** Di che peso parla l'etichetta di un prodotto ('raw', 'drained'), se la sua famiglia lo dice; altrimenti null (vedi foodState.js). */
export const typicalState = (name, kcal) => familyOf(name, kcal)?.state ?? null;

/**
 * La porzione da proporre per un prodotto: quella scritta sulla confezione se è credibile (non più del doppio della tipica della sua famiglia: «200 g» di pasta secca
 * o un vasetto di pesto da 200 g non sono porzioni), altrimenti la tipica; senza né l'una né l'altra, null.
 * @returns {{ grams: number, label: string } | null}
 */
export function portionFor({ name, kcal, serving }) {
  const typical = typicalPortion(name, kcal);
  if (serving > 0 && !(typical && serving > 2 * typical.grams)) return { grams: serving, label: PORTION_LABEL };
  return typical;
}

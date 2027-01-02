import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FOODS, searchFoods, findFood, matchUsed, firstMatches, makeCustomFood, normalizeCustomFoods, foldText, stemWord, matchFoods,
  hasVariants, resolveFoodVariant, variantFood, pickVariant, flatFoods, listFoods, defaultServing, customFoodNameFor, suggestQuery } from '../src/data/foods.js';
import { isPlausibleFood, isPer100Amount, extendedMismatches } from '../src/nutrition.js';
import { makeEntry } from '../src/log.js';
import { LIMITS, BACKUP } from '../src/config.js';

// Le voci registrabili: gli alimenti semplici e i tipi dei gruppi (Latte -> Intero, Scremato...) già "appiattiti" come finiscono nel diario.
const LOGGABLE = flatFoods();
const GROUPS = FOODS.filter(hasVariants);

// Le bevande alcoliche portano `alcohol: true`: le loro kcal vengono anche dall'alcol (7 kcal/g), che l'app non traccia,
// quindi 4P + 4C + 9F non può tornare e il controllo di plausibilità le esenta.
const alcoholic = LOGGABLE.filter(f => f.alcohol);
const atwater = ({ protein, carbs, fat }) => 4 * protein + 4 * carbs + 9 * fat;

test('id univoci (gruppi, tipi e alimenti semplici insieme) e nomi univoci, anche senza accenti', () => {
  const ids = [...GROUPS.map(g => g.id), ...LOGGABLE.map(f => f.id)];
  assert.equal(new Set(ids).size, ids.length);
  for (const list of [FOODS, LOGGABLE]) assert.equal(new Set(list.map(f => foldText(f.name))).size, list.length);
});

test('il dizionario ha almeno 500 voci registrabili (è stato tolto qualcosa per sbaglio?)', () => {
  assert.ok(LOGGABLE.length >= 500, `solo ${LOGGABLE.length} voci`);
});

test('gruppi ben formati: id "gruppo-…", almeno due tipi, un default che esiste, niente valori propri, etichette uniche', () => {
  assert.deepEqual(GROUPS.map(g => g.id).sort(), ['gruppo-latte', 'gruppo-pane', 'gruppo-pasta', 'gruppo-pollo', 'gruppo-riso', 'gruppo-tonno', 'gruppo-yogurt']);
  for (const group of GROUPS) {
    assert.match(group.id, /^gruppo-[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.ok(group.variants.length >= 2, group.id);
    assert.ok(group.variants.some(v => v.id === group.defaultVariant), `${group.id}: default ${group.defaultVariant}`);
    assert.equal('per100g' in group, false, group.id);
    assert.ok(group.variants.every(v => typeof v.label === 'string' && v.label.trim() !== ''), group.id);
    assert.equal(new Set(group.variants.map(v => foldText(v.label))).size, group.variants.length, `${group.id}: etichette doppie`);
  }
});

test('ogni voce è ben formata: id in kebab-case, nome corto, valori non negativi con al massimo un decimale', () => {
  for (const food of LOGGABLE) {
    assert.match(food.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, food.id);
    assert.ok(food.name.length >= 2 && food.name.length <= LIMITS.customFood.nameMax, `${food.id}: nome di ${food.name.length} caratteri`);
    for (const key of ['kcal', 'protein', 'carbs', 'fat']) {
      const value = food.per100g[key];
      assert.ok(Number.isFinite(value) && value >= 0 && value === Math.round(value * 10) / 10, `${food.id}.${key} = ${value}`);
    }
    assert.ok(food.per100g.kcal <= 900, `${food.id}: ${food.per100g.kcal} kcal per 100 g`);
  }
});

test('ogni voce del dizionario è plausibile (macro <= 100 g, kcal coerenti), tranne le bevande alcoliche', () => {
  assert.deepEqual(LOGGABLE.filter(f => !f.alcohol && !isPlausibleFood(f.per100g)).map(f => f.name), []);
});

test('bevande alcoliche: il flag alcohol c\'è solo dove le kcal superano 4P+4C+9F (c\'è dell\'alcol) e i valori sono sensati', () => {
  assert.ok(alcoholic.length >= 10, `solo ${alcoholic.length} bevande alcoliche`);
  for (const food of alcoholic) {
    const { kcal, protein, carbs, fat } = food.per100g;
    assert.ok(kcal > atwater(food.per100g) && kcal <= 300 && protein + carbs + fat <= 100, food.id);
  }
});

test('isPlausibleFood: respinge i valori impossibili', () => {
  assert.equal(isPlausibleFood({ kcal: 200, protein: 27, carbs: 45, fat: 88 }), false); // macro > 100 g
  assert.equal(isPlausibleFood({ kcal: 600, protein: 5, carbs: 5, fat: 5 }), false);    // kcal che non tornano
  assert.equal(isPlausibleFood({ kcal: 59, protein: 10, carbs: 3.6, fat: 0.4 }), true);
});

test('porzioni a pezzi: etichetta non vuota, grammi interi nei limiti, etichette uniche per alimento', () => {
  const withPortions = [...LOGGABLE, ...GROUPS].filter(f => 'portions' in f);
  assert.ok(withPortions.length >= 30);
  for (const food of withPortions) {
    assert.ok(Array.isArray(food.portions) && food.portions.length > 0, food.id);
    for (const { label, grams } of food.portions) {
      assert.ok(typeof label === 'string' && label.trim() !== '', `${food.id}: etichetta`);
      assert.ok(Number.isInteger(grams) && grams >= LIMITS.grams.min && grams <= LIMITS.grams.max, `${food.id}: ${grams} g`);
    }
    assert.equal(new Set(food.portions.map(p => p.label)).size, food.portions.length, `${food.id}: etichette doppie`);
  }
  assert.deepEqual(findFood('uovo').portions, [{ label: '1 uovo', grams: 60 }]);
});

test('alias: solo testi non vuoti', () => {
  for (const food of [...FOODS, ...GROUPS.flatMap(g => g.variants)].filter(f => 'aliases' in f)) {
    assert.ok(Array.isArray(food.aliases) && food.aliases.length > 0 && food.aliases.every(a => typeof a === 'string' && a.trim() !== ''), food.id);
  }
});

// ---------- Ricerca ----------
const mk = name => ({ id: name, name, per100g: { kcal: 0, protein: 0, carbs: 0, fat: 0 } });
const names = (query, foods = FOODS) => matchFoods(query, foods).map(f => f.name);
/** Il nome di un risultato come lo registrerebbe chi lo tocca: per un gruppo con il tipo indicato dalla ricerca, "Gruppo (Tipo)". */
const label = food => (food.matchedVariantId ? variantFood(food, food.matchedVariantId).name : food.name);

test('foldText: minuscolo, senza accenti, senza spazi ai bordi', () => {
  assert.equal(foldText('  Caffè '), 'caffe');
  assert.equal(foldText('PERCHÉ'), 'perche');
  assert.equal(foldText("Fiocchi d'avena"), "fiocchi d'avena");
});

test('stemWord: singolare e plurale coincidono, le parole corte restano intere', () => {
  assert.equal(stemWord('uova'), stemWord('uovo'));
  assert.equal(stemWord('spaghetti'), stemWord('spaghetto'));
  assert.equal(stemWord('arancia'), stemWord('arance'));
  assert.equal(stemWord('uva'), 'uva');
  assert.equal(stemWord('yogurt'), 'yogurt');
});

test('matchFoods: accenti e plurali non contano', () => {
  assert.ok(names('uova').includes('Uovo intero'));
  assert.ok(names('caffè').includes('Caffè (espresso)'));
  assert.deepEqual(names('caffe'), names('caffè'));
  assert.ok(names('pomodori').includes('Pomodori'));
  assert.equal(names('banane')[0], 'Banana');
  assert.equal(names('CAFFÈ')[0], 'Caffè (espresso)');
});

test('matchFoods: gli alias portano all\'alimento giusto', () => {
  assert.equal(names('spaghetti')[0], 'Pasta');                       // alias del gruppo Pasta: viene per primo...
  assert.ok(names('spaghetti').includes('Pasta alle vongole'));       // ...poi i piatti che si chiamano anche "spaghetti alle vongole"                    // alias del gruppo Pasta
  assert.ok(names('nutella').includes('Crema di nocciole e cacao'));
  assert.ok(names('espresso').includes('Caffè (espresso)'));
});

test('matchFoods: i termini che prima non trovavano nulla ora trovano qualcosa', () => {
  for (const query of ['uova', 'caffè', 'spaghetti', 'pizza', 'prosciutto', 'prosciutto crudo', 'prosciutto cotto', 'zucchero', 'birra', 'vino']) {
    assert.ok(matchFoods(query, FOODS).length > 0, query);
  }
  assert.equal(names('prosciutto cotto')[0], 'Prosciutto cotto');   // poi i piatti che lo contengono (Pizza prosciutto cotto)
});

test('matchFoods: parola intera prima delle sottostringhe ("mela" non porta Melanzane in cima)', () => {
  const found = names('mela');
  assert.equal(found[0], 'Mela');
  assert.ok(found.indexOf('Melanzane') > found.indexOf('Mela'));       // c'è, ma dopo
  assert.ok(!names('latte').includes('Lattuga'));
});

test('matchFoods: se il testo cercato è esattamente un nome o un alias, quell\'alimento viene per primo ("pesca" non porta il pesce spada in cima)', () => {
  assert.equal(names('pesca')[0], 'Pesche');            // "pesca" e "pesce" hanno la stessa radice: senza questa regola vincerebbe il pesce spada
  assert.equal(names('fico')[0], 'Fichi freschi');
  assert.equal(names('mela')[0], 'Mela');
  assert.equal(names('gin')[0], 'Superalcolici (vodka, whisky, rum, gin)');
  assert.ok(!names('pesca').includes('Pesce spada'));   // stessa radice ma un'altra parola: il pesce spada non c'entra (vedi wordForms)
  assert.ok(names('pesce').includes('Pesce spada'));
});

test('matchFoods: chi inizia con la query viene prima delle sottostringhe interne', () => {
  const foods = ['Torta allo yogurt', 'Biscotto', 'Yogurt greco', 'Fragole e yogurt'].map(mk);
  assert.deepEqual(names('yogu', foods), ['Yogurt greco', 'Torta allo yogurt', 'Fragole e yogurt']);   // inizia con, poi inizio di parola
  assert.deepEqual(names('ogurt', foods), ['Torta allo yogurt', 'Yogurt greco', 'Fragole e yogurt']);  // tutte dentro: ordine di partenza
});

test('matchFoods: query vuota = tutti nello stesso ordine; nessuna corrispondenza = niente', () => {
  assert.deepEqual(matchFoods('   ', FOODS), FOODS);
  assert.deepEqual(matchFoods('xyzzy', FOODS), []);
});

test('copertura: gli alimenti che si cercano di più ci sono (piatti italiani, formaggi, salumi, pesce, dolci, bevande, integratori)', () => {
  const queries = ['carbonara', 'lasagne', 'tiramisù', 'cotoletta', 'mozzarella di bufala', 'fiordilatte', 'burrata', 'gorgonzola', 'pollo arrosto', 'hamburger',
    'patatine fritte', 'sushi', 'kebab', 'arancino', 'falafel', 'tè', 'ciabatta', 'pane di segale', 'focaccia', 'grissini', 'taralli', 'croissant', 'pancake',
    'granola', 'frollini', 'amaretti', 'panettone', 'torrone', 'gelato al cioccolato', 'pesto', 'ketchup', 'whey', 'barretta proteica', 'olive', 'lamponi', 'limone',
    'mango', 'cocomero', 'datterini', 'spritz', 'prosecco', 'arachidi', 'pinoli', 'chia', 'pancetta', 'guanciale', 'mortadella', 'salame', 'wurstel', 'spigola',
    'trota', 'polpo', 'cozze', 'seitan', 'tempeh', 'edamame', 'minestrone', 'risotto', 'parmigiana', 'pizza marinara', 'pasta cotta', 'riso cotto', 'spremuta',
    'olio di oliva', 'fiocchi di avena', 'latte di avena', 'burro di arachidi', 'succo di arancia'];
  assert.deepEqual(queries.filter(query => matchFoods(query, FOODS).length === 0), []);
});

test('copertura: nelle ricerche ambigue il primo risultato è quello giusto', () => {
  for (const [query, first] of [['pizza marinara', 'Pizza marinara'], ['tè', 'Tè (senza zucchero)'], ['pollo arrosto', 'Pollo (Arrosto)'],
    ['mozzarella di bufala', 'Mozzarella di bufala'], ['pasta cotta', 'Pasta (Cotta)'], ['riso cotto', 'Riso (Bianco cotto)'], ['carbonara', 'Pasta alla carbonara'],
    ['skyr', 'Yogurt (Skyr)'], ['ciabatta', 'Pane (Ciabatta)']]) {
    assert.equal(label(matchFoods(query, FOODS)[0]), first, query);
  }
});

// I tester non trovavano molti cibi nostrani (ossobuco, pizzoccheri, ricciarelli...): ognuno di questi prima non dava nessun risultato.
test('copertura: i cibi nostrani che i tester non trovavano ora hanno un risultato', () => {
  const queries = ['pizzoccheri', 'orecchiette', 'trofie', 'bucatini', 'pasta alla norma', 'pasta alle vongole', 'spaghetti allo scoglio', 'pasta alla gricia', 'pasta e patate',
    'ribollita', 'zuppa di farro', 'passato di verdure', 'cous cous', 'risotto alla pescatora', 'risotto al radicchio', 'crespelle', 'supplì', 'panzanella', 'caponata', 'peperonata',
    "olive all'ascolana", 'mozzarella in carrozza', 'focaccia di recco', 'gnocco fritto', 'saltimbocca', 'scaloppine', 'ossobuco', 'arrosto di vitello', 'trippa', 'frittura di calamari',
    'fritto misto', 'sarde', 'uova strapazzate', 'insalata di pollo', 'vitello tonnato', 'prosciutto e melone', 'carpaccio', 'pollo alla cacciatora', 'zampone', 'culatello', 'nduja',
    'bollito misto', 'brasato', 'baccalà mantecato', 'caciocavallo', 'ricotta di pecora', 'bocconcini', 'stracciatella', 'caprino', 'primosale', 'halloumi', 'pizza al taglio',
    'pane toscano', 'pane di altamura', 'tigella', 'crostini', 'panino al latte', 'pan brioche', 'panzerotto', 'calzone', 'piadina prosciutto e formaggio', 'panino con mortadella',
    'maritozzo', 'bignè', 'zeppola', 'cassata', 'torta della nonna', 'torta di mele', 'ricciarelli', 'zabaione', 'granita', 'tartufo', 'semifreddo', 'strudel', 'pastiera', 'struffoli',
    'chiacchiere', 'castagnaccio', 'torta caprese', 'torta al cioccolato', 'crema pasticcera', 'gelato alla frutta', "fichi d'india", 'nespole', 'scarola', 'puntarelle', 'giardiniera',
    'melanzane grigliate', 'zucchine grigliate', 'farinata', 'vermouth', 'lambrusco', 'pasta fresca'];
  assert.deepEqual(queries.filter(query => matchFoods(query, FOODS).length === 0), []);
});

test('copertura: per i cibi nostrani il primo risultato è quello giusto', () => {
  for (const [query, first] of [['ossobuco', 'Ossobuco alla milanese'], ['pizzoccheri', 'Pizzoccheri alla valtellinese'], ['ricciarelli', 'Ricciarelli'], ['caciocavallo', 'Caciocavallo'],
    ['vitello tonnato', 'Vitello tonnato'], ['pasta alla norma', 'Pasta alla norma'], ['torta della nonna', 'Torta della nonna'], ['pasta e patate', 'Pasta e patate'],
    ['trippa', 'Trippa alla fiorentina'], ['maritozzo', 'Maritozzo con la panna'], ['nduja', 'Nduja calabrese'], ['frittura di calamari', 'Calamari fritti']]) {
    assert.equal(label(matchFoods(query, FOODS)[0]), first, query);
  }
});

// Snack e prodotti di marca comuni (Twix e simili): prima c'erano solo voci generiche, chi cercava "Twix" non trovava nulla. Per ognuno, scritto come lo scrive chi cerca,
// il primo risultato deve essere proprio quel prodotto.
test('copertura: gli snack e i prodotti di marca più comuni in Italia ci sono, e vengono per primi', () => {
  const expected = [['twix', 'Twix'], ['snickers', 'Snickers'], ['mars', 'Mars'], ['bounty', 'Bounty'], ['kitkat', 'KitKat'], ['kit kat', 'KitKat'], ['kinder bueno', 'Kinder Bueno'],
    ['kinder cereali', 'Kinder Cereali'], ['kinder cioccolato', 'Kinder Cioccolato'], ['kinder delice', 'Kinder Délice'], ['kinder fetta al latte', 'Kinder Fetta al Latte'],
    ['kinder brioss', 'Kinder Brioss'], ['kinder paradiso', 'Kinder Paradiso'], ['ferrero rocher', 'Ferrero Rocher'], ['raffaello', 'Raffaello'], ['mon cheri', 'Mon Chéri'],
    ['baci perugina', 'Baci Perugina'], ['duplo', 'Duplo'], ['pocket coffee', 'Pocket Coffee'], ['toblerone', 'Toblerone'], ['lindt excellence', 'Lindt Excellence 70%'],
    ['lindor', 'Lindt Lindor'], ["m&m's", "M&M's (arachidi)"], ['smarties', 'Smarties'], ['nutella b-ready', 'Nutella B-ready'], ['nutella biscuits', 'Nutella Biscuits'],
    ['haribo', "Haribo Orsetti d'oro"], ['tronky', 'Tronky'], ['pan di stelle', 'Biscotti Pan di Stelle'], ['gocciole', 'Gocciole Pavesi'], ['oreo', 'Oreo'], ['ringo', 'Ringo'],
    ['pavesini', 'Pavesini'], ['abbracci', 'Abbracci'], ['baiocchi', 'Baiocchi'], ['macine', 'Macine'], ['tarallucci', 'Tarallucci'], ["mcvitie's digestive", "McVitie's Digestive"],
    ['girella', 'Girella'], ['gran cereale', 'Gran Cereale'], ['pan goccioli', 'Pan Goccioli'], ['gran pavesi', 'Gran Pavesi'], ['tuc', 'TUC'], ['ritz', 'Ritz'],
    ['pringles', 'Pringles Original'], ['fonzies', 'Fonzies'], ['san carlo', 'Patatine San Carlo'], ['doritos', 'Doritos'], ['red bull', 'Red Bull'], ['estathé', 'Estathé limone'],
    ['special k', 'Special K (barretta)'], ['sottilette', 'Sottilette']];
  assert.deepEqual(expected.filter(([query, first]) => label(matchFoods(query, FOODS)[0] ?? { name: '—' }) !== first).map(([query]) => query), []);
});

test('searchFoods: senza distinzione di maiuscole, e gli alimenti personali vengono prima', async () => {
  const found = await searchFoods('POLLO');
  assert.ok(found.length > 0 && found.every(f => f.name.toLowerCase().includes('pollo')));
  const mine = makeCustomFood({ name: 'Pollo di Chiara', per100g: { kcal: 100, protein: 20, carbs: 0, fat: 2 } });
  assert.equal((await searchFoods('pollo', [mine]))[0].id, mine.id);
  assert.ok((await searchFoods('uova')).some(f => f.id === 'uovo'));
});

test('findFood trova sia i cibi di base sia quelli personali (e null se non esiste)', () => {
  const mine = makeCustomFood({ name: 'X', per100g: { kcal: 1, protein: 0, carbs: 0, fat: 0 } });
  assert.equal(findFood('banana').name, 'Banana');
  assert.equal(findFood(mine.id, [mine]).name, 'X');
  assert.equal(findFood('boh'), null);
});

test('normalizeCustomFoods scarta le voci rovinate', () => {
  const good = makeCustomFood({ name: 'Ok', per100g: { kcal: 10, protein: 1, carbs: 1, fat: 0 } });
  assert.deepEqual(normalizeCustomFoods([good, { id: 5 }, null, { id: 'a', name: 'b', per100g: { kcal: 'x' } }]).map(f => f.id), [good.id]);
  assert.deepEqual(normalizeCustomFoods('boh'), []);
});

// ---------- Gruppi con tipi (Latte -> Parzialmente scremato, Scremato...) ----------
// Un gruppo finto: i test delle funzioni non dipendono dai valori del dizionario.
const latteFinto = { id: 'gruppo-latte-finto', name: 'Latte', defaultVariant: 'lf-ps', portions: [{ label: '1 tazza', grams: 200 }],
  variants: [
    { id: 'lf-ps', label: 'Parzialmente scremato', per100g: { kcal: 46, protein: 3.4, carbs: 4.9, fat: 1.6 } },
    { id: 'lf-scremato', label: 'Scremato', per100g: { kcal: 35, protein: 3.5, carbs: 5, fat: 0.2 }, portions: [{ label: 'Goccio', grams: 30 }] },
  ] };
const banana = () => findFood('banana');

test('resolveFoodVariant: il tipo chiesto, con i suoi valori e le sue porzioni', () => {
  assert.deepEqual(resolveFoodVariant(latteFinto, 'lf-scremato'),
    { variantId: 'lf-scremato', label: 'Scremato', per100g: { kcal: 35, protein: 3.5, carbs: 5, fat: 0.2 }, portions: [{ label: 'Goccio', grams: 30 }] });
});

test('resolveFoodVariant: senza tipo o con un tipo sconosciuto vale il default; senza porzioni proprie valgono quelle del gruppo', () => {
  assert.equal(resolveFoodVariant(latteFinto).variantId, 'lf-ps');
  assert.equal(resolveFoodVariant(latteFinto, 'boh').variantId, 'lf-ps');
  assert.deepEqual(resolveFoodVariant(latteFinto, 'lf-ps').portions, [{ label: '1 tazza', grams: 200 }]);
});

test('resolveFoodVariant: un alimento senza tipi dà null', () => {
  assert.equal(hasVariants(banana()), false);
  assert.equal(hasVariants(latteFinto), true);
  assert.equal(resolveFoodVariant(banana(), 'x'), null);
});

test('variantFood: l\'alimento da registrare ha l\'id del tipo e il nome "Gruppo (Tipo)"; un alimento semplice resta com\'è', () => {
  assert.deepEqual(variantFood(latteFinto, 'lf-scremato'),
    { id: 'lf-scremato', name: 'Latte (Scremato)', per100g: { kcal: 35, protein: 3.5, carbs: 5, fat: 0.2 }, portions: [{ label: 'Goccio', grams: 30 }] });
  assert.equal(variantFood(banana(), 'x'), banana());
});

test('la voce del diario di un tipo ha la forma di sempre: id del tipo, nome "Gruppo (Tipo)", valori del tipo', () => {
  const { id, ...entry } = makeEntry(variantFood(latteFinto, 'lf-scremato'), 200);
  assert.equal(typeof id, 'string');
  assert.deepEqual(entry, { foodId: 'lf-scremato', name: 'Latte (Scremato)', grams: 200, kcal: 70, protein: 7, carbs: 10, fat: 0.4 });
});

test('pickVariant: prima il tipo indicato dalla ricerca, poi il più usato di recente, poi il default', () => {
  assert.equal(pickVariant(latteFinto, { matchedVariantId: 'lf-scremato', recentIds: ['lf-ps'] }), 'lf-scremato');
  assert.equal(pickVariant(latteFinto, { recentIds: ['banana', 'lf-scremato'] }), 'lf-scremato');
  assert.equal(pickVariant(latteFinto, { matchedVariantId: 'boh' }), 'lf-ps');
  assert.equal(pickVariant(latteFinto), 'lf-ps');
});

test('un alimento personale non ha tipi: si apre e si registra com\'è', () => {
  const mine = makeCustomFood({ name: 'Latte di Chiara', per100g: { kcal: 50, protein: 3, carbs: 5, fat: 2 } });
  assert.equal(pickVariant(mine, { recentIds: [mine.id] }), null);
  assert.equal(variantFood(mine, null), mine);
});

test('flatFoods: gli alimenti semplici restano, ogni gruppo diventa i suoi tipi', () => {
  assert.deepEqual(flatFoods([banana(), latteFinto]).map(f => f.id), ['banana', 'lf-ps', 'lf-scremato']);
});

// Gli id finiscono nel diario (foodId): se uno sparisse, quelle voci perderebbero Recenti e porzioni. La lista si allunga e basta.
const PAST_IDS = JSON.parse(readFileSync(new URL('./fixtures/food-ids.json', import.meta.url), 'utf8'));

// Id tolti apposta, con il motivo. «acqua»: non è un alimento (0 kcal) e l'acqua si conta già nell'obiettivo giornaliero (scheda Acqua); le voci già nei diari restano com'erano
// (sono copie: nome, grammi e valori), solo non compaiono più tra i Recenti.
const REMOVED_ON_PURPOSE = ['acqua'];

test('ogni id che il dizionario ha avuto si trova ancora, tranne quelli tolti apposta (le voci già nei diari non perdono Recenti e porzioni)', () => {
  assert.ok(PAST_IDS.length >= 424);
  assert.deepEqual(PAST_IDS.filter(id => !REMOVED_ON_PURPOSE.includes(id) && !findFood(id)), []);
  assert.deepEqual(REMOVED_ON_PURPOSE.filter(id => findFood(id)), [], 'un id tolto apposta è tornato');
});

test('l\'acqua semplice non è una voce (si conta nella scheda Acqua): cercando «acqua» non c\'è una voce da 0 kcal, e l\'acqua tonica (zuccherata) resta', () => {
  assert.equal(FOODS.some(food => food.id === 'acqua' || (food.per100g?.kcal === 0 && /^acqua\b/i.test(food.name))), false);
  assert.equal(matchFoods('acqua', FOODS).some(food => food.id === 'acqua-tonica'), true);
  assert.equal(FOODS.some(food => (food.aliases ?? []).some(alias => ['acqua naturale', 'acqua frizzante'].includes(alias))), false);
});

test('ogni id del dizionario è nella lista della guardia (un id nuovo va aggiunto a test/fixtures/food-ids.json)', () => {
  assert.deepEqual(flatFoods().map(f => f.id).filter(id => !PAST_IDS.includes(id)), []);
});

// ---------- Ricerca con i gruppi ----------
const zero = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
const vegetaliFinti = { id: 'gruppo-vegetali-finti', name: 'Latte', defaultVariant: 'vf-soia',
  variants: [{ id: 'vf-soia', label: 'Soia', per100g: zero }, { id: 'vf-avena', label: 'Avena', per100g: zero }] };
const pastaFinta = { id: 'gruppo-pasta-finta', name: 'Pasta', defaultVariant: 'pf-cruda', aliases: ['spaghetti'],
  variants: [{ id: 'pf-cruda', label: 'Cruda', per100g: zero }, { id: 'pf-integrale', label: 'Integrale cruda', per100g: zero }] };

test('ricerca: se la query indica un tipo il gruppo torna una volta, con quel tipo; se nomina solo il gruppo, senza tipo', () => {
  const found = query => matchFoods(query, [latteFinto]).map(f => [f.id, f.matchedVariantId]);
  assert.deepEqual(found('latte scremato'), [['gruppo-latte-finto', 'lf-scremato']]);
  assert.deepEqual(found('latte'), [['gruppo-latte-finto', undefined]]);   // una riga sola, anche se ogni tipo si chiama "Latte ..."
});

test('ricerca: le parole di servizio ("di", "d\'", "al", "con"...) non contano', () => {
  assert.equal(matchFoods('latte di soia', [vegetaliFinti])[0]?.matchedVariantId, 'vf-soia');
  assert.equal(matchFoods("latte d'avena", [vegetaliFinti])[0]?.matchedVariantId, 'vf-avena');
  assert.deepEqual(names('pane di segale', [mk('Pane segale')]), ['Pane segale']);
});

test('ricerca: le parole degli alias del gruppo valgono anche per i suoi tipi ("spaghetti integrali" -> Pasta integrale)', () => {
  assert.equal(matchFoods('spaghetti integrali', [pastaFinta])[0]?.matchedVariantId, 'pf-integrale');
  assert.equal(matchFoods('spaghetti', [pastaFinta])[0]?.matchedVariantId, undefined);   // alias del gruppo: nessun tipo in particolare
});

test('ricerca: il risultato con il tipo è una copia, il gruppo del dizionario non cambia', () => {
  const [found] = matchFoods('latte scremato', [latteFinto]);
  assert.equal(found?.matchedVariantId, 'lf-scremato');
  assert.notEqual(found, latteFinto);
  assert.equal('matchedVariantId' in latteFinto, false);
});

test('ricerca: i tuoi alimenti vengono prima quando corrispondono bene, anche di un nome del dizionario uguale alla query', () => {
  const mine = name => makeCustomFood({ name, per100g: zero });
  assert.deepEqual(names('pollo', [mine('Pollo di Chiara'), mk('Pollo')]), ['Pollo di Chiara', 'Pollo']);
  assert.deepEqual(names('ara', [mine('Spremuta di arancia'), mk('Arachidi')]), ['Arachidi', 'Spremuta di arancia']);   // solo dentro il nome: vale il livello
});

// ---------- I gruppi del dizionario ----------
const latte = FOODS.find(f => f.id === 'gruppo-latte');

test('"latte": il gruppo Latte una volta sola, per primo, senza tipo indicato; si apre sul parzialmente scremato', () => {
  const found = matchFoods('latte', FOODS);
  assert.equal(found[0].id, 'gruppo-latte');
  assert.equal(found.filter(f => f.id === 'gruppo-latte').length, 1);
  assert.equal(found[0].matchedVariantId, undefined);
  assert.equal(pickVariant(found[0], { matchedVariantId: found[0].matchedVariantId }), 'latte-ps');
});

test('"latte scremato", "latte di soia", "petto di pollo"...: il gruppo con il tipo già scelto', () => {
  for (const [query, groupId, variantId] of [['latte scremato', 'gruppo-latte', 'latte-scremato'], ['latte di soia', 'gruppo-latte', 'latte-soia'],
    ["latte d'avena", 'gruppo-latte', 'latte-avena'], ['petto di pollo', 'gruppo-pollo', 'petto-pollo'], ['spaghetti integrali', 'gruppo-pasta', 'pasta-integrale']]) {
    const [first] = matchFoods(query, FOODS);
    assert.deepEqual([first.id, pickVariant(first, { matchedVariantId: first.matchedVariantId })], [groupId, variantId], query);
  }
});

test('alias del gruppo: "spaghetti" porta a Pasta senza un tipo in particolare, anche scritto a metà', () => {
  for (const query of ['spaghetti', 'spag']) {
    const [first] = matchFoods(query, FOODS);
    assert.deepEqual([first.id, first.matchedVariantId], ['gruppo-pasta', undefined], query);
  }
});

test('"riso": prima il gruppo Riso, poi il latte di riso (un tipo di un altro gruppo non lo scavalca)', () => {
  const found = matchFoods('riso', FOODS);
  assert.equal(found[0].id, 'gruppo-riso');
  assert.equal(found.find(f => f.id === 'gruppo-latte')?.matchedVariantId, 'latte-riso');
});

test('le voci già nei diari si ritrovano come tipi, con le porzioni giuste (Recenti e modifica non cambiano)', () => {
  assert.deepEqual(findFood('pasta'),
    { id: 'pasta', name: 'Pasta (Cruda)', per100g: { kcal: 353, protein: 10.9, carbs: 79, fat: 1.4, fiberG: 3, satFatG: 0.3, saltG: 0, sugarsG: 3 }, portions: [{ label: '1 porzione', grams: 80 }], source: 'curato' });
  assert.deepEqual(findFood('pasta-cotta').portions, [{ label: '1 porzione', grams: 220 }]);
  assert.deepEqual(findFood('latte-ps').portions, [{ label: '1 tazza / bicchiere', grams: 200 }, { label: 'Goccio nel caffè', grams: 30 }]);
  assert.equal(latte.defaultVariant, 'latte-ps');
  assert.equal(findFood('gruppo-latte'), null);                       // un gruppo non si registra mai: nel diario va sempre un tipo
});

// ---------- Elenco del pannello ----------
test('listFoods: a ricerca vuota solo i tuoi alimenti (il dizionario si cerca, non si scorre)', async () => {
  const mine = makeCustomFood({ name: 'Torta della nonna', per100g: { kcal: 350, protein: 6, carbs: 45, fat: 16 } });
  assert.deepEqual(await listFoods('', [mine]), [mine]);
  assert.deepEqual(await listFoods('   ', []), []);
});

test('listFoods: scrivendo è la ricerca di sempre', async () => {
  assert.deepEqual(await listFoods('latte'), await searchFoods('latte'));
});

test('customFoodNameFor: il nome che il modulo "alimento tuo" propone per ciò che hai cercato', () => {
  assert.equal(customFoodNameFor('  torta   della nonna '), 'Torta della nonna');   // niente spazi ai bordi o doppi, prima lettera maiuscola
  assert.equal(customFoodNameFor('è buono'), 'È buono');
  assert.equal(customFoodNameFor('Pasta'), 'Pasta');
  assert.equal(customFoodNameFor(''), '');
  assert.equal(customFoodNameFor('   '), '');
});

// ---------- Porzione proposta ----------
test('defaultServing: i grammi dell\'ultima volta, altrimenti la prima porzione, altrimenti 100 g', () => {
  const uovo = findFood('uovo');
  assert.deepEqual(defaultServing(uovo), { grams: 60, label: '1 uovo' });
  assert.deepEqual(defaultServing(uovo, 120), { grams: 120, label: null });
  assert.deepEqual(defaultServing(uovo, 60), { grams: 60, label: '1 uovo' });   // l'etichetta solo se i grammi sono quelli di una porzione
  assert.deepEqual(defaultServing(findFood('petto-pollo')), { grams: 100, label: null });   // niente porzioni, mai usato
});

test('defaultServing: grammi dell\'ultima volta non validi si ignorano', () => {
  for (const bad of [0, -5, Number.NaN, undefined, null]) {
    assert.deepEqual(defaultServing(findFood('uovo'), bad), { grams: 60, label: '1 uovo' }, String(bad));
  }
});

test('la prima porzione è quella proposta: il latte una tazza, i nuggets sei', () => {
  assert.deepEqual(defaultServing(findFood('latte-ps')), { grams: 200, label: '1 tazza / bicchiere' });
  assert.deepEqual(defaultServing(findFood('nuggets-pollo')), { grams: 108, label: '6 nuggets' });
});

// ---------- Sinonimi e voci attese (Beta Testing Report, S8 e S12) ----------

test('sinonimi del report: la voce giusta in cima e, quando si trova tramite un sinonimo, il sinonimo nella riga (matchedAlias)', () => {
  // [cosa si scrive, id della prima voce, sinonimo mostrato (null = si è trovata dal nome)]
  for (const [query, id, alias] of [
    ['nutella', 'crema-nocciole', 'Nutella'], ['rughetta', 'rucola', 'Rughetta'], ["chiara d'uovo", 'albume', "Chiara d'uovo"], ['carne trita', 'macinato-manzo', 'Carne trita'],
    ['french fries', 'patatine-fritte', 'French fries'], ['granoturco', 'mais-dolce', 'Granoturco'], ['pasta fredda', 'insalata-pasta', 'Pasta fredda'],
    ['coca cola', 'cola', 'Coca cola'], ['fiordilatte', 'mozzarella', 'Fiordilatte'], ['the', 'te', 'The'], ['thè', 'te', 'The'], ['mcdonalds', 'big-mac', 'McDonalds'],
    ['big mac', 'big-mac', null], ['supplì', 'suppli', null], ['parmigiana', 'parmigiana-melanzane', null], ['mela', 'mela', null], ['uova', 'uovo', null],
  ]) {
    const [match] = matchFoods(query, FOODS);
    assert.equal(match?.id, id, `«${query}»: prima voce ${match?.id}`);
    assert.equal(match?.matchedAlias ?? null, alias, `«${query}»: sinonimo mostrato`);
  }
});

test('sinonimi: «supplì» non è più un alias dell\'arancino (sono due cose), «the» viene prima di Estathé, i tipi di un gruppo restano con il loro tipo e senza sinonimo', () => {
  assert.equal(matchFoods('supplì', FOODS).some(food => food.id === 'arancino'), false);
  assert.equal(matchFoods('arancino', FOODS)[0].id, 'arancino');
  const the = matchFoods('the', FOODS).map(food => food.id);
  assert.ok(the.indexOf('te') >= 0 && the.indexOf('te') < the.indexOf('estathe-limone'));
  const skyr = matchFoods('skyr', FOODS)[0];
  assert.deepEqual([skyr.id, skyr.matchedVariantId, skyr.matchedAlias], ['gruppo-yogurt', 'skyr', undefined]);
});

test('matchFoods: una voce trovata dal nome è la stessa dell\'elenco (nessuna copia), una trovata da un sinonimo è una copia con matchedAlias e l\'elenco non cambia', () => {
  assert.equal(matchFoods('mela', FOODS)[0], FOODS.find(food => food.id === 'mela'));
  const nutella = matchFoods('nutella', FOODS)[0];
  assert.notEqual(nutella, FOODS.find(food => food.id === 'crema-nocciole'));
  assert.equal(FOODS.find(food => food.id === 'crema-nocciole').matchedAlias, undefined);
});

test('Big Mac: i valori per 100 g della pagina ufficiale McDonald\'s (229 kcal) e il panino intero fanno le 524 kcal dichiarate', () => {
  const bigMac = findFood('big-mac');
  assert.deepEqual(bigMac.per100g, { kcal: 229, protein: 12, carbs: 19, fat: 12 });
  assert.deepEqual(defaultServing(bigMac), { grams: 229, label: '1 panino' });
  assert.equal(makeEntry(bigMac, 229).kcal, 524);
});

// ---------- Refusi (Beta Testing Report, S1): suggestQuery corregge ciò che il dizionario curato non trova ----------
// Ogni riga: [refuso scritto, testo corretto, id che deve stare tra le prime due voci che il testo corretto trova].
const TYPOS = [
  ['bananna', 'banana', 'banana'], ['pomodorri', 'pomodori', 'pomodori'], ['lasange', 'lasagne', 'lasagne'], ['tiramissu', 'tiramisù', 'tiramisu'],
  ['expresso', 'espresso', 'caffe'], ['mozarella', 'mozzarella', 'mozzarella'], ['parmiggiana', 'parmigiana', 'parmigiana-melanzane'],
  ['hamburgher', 'hamburger', 'hamburger-manzo'], ['petto di polo', 'petto di pollo', 'gruppo-pollo'], ['biscoti', 'biscotti', 'biscotti-secchi'],
  ['nutela', 'nutella', 'crema-nocciole'], ['capuccino', 'cappuccino', 'cappuccino'], ['pasta carbonarra', 'pasta carbonara', 'pasta-carbonara'],
  ['spagetti', 'spaghetti', 'gruppo-pasta'], ['cioccolatto', 'cioccolato', 'cioccolato-fondente'], ['prosciuto', 'prosciutto', 'prosciutto-crudo'],
  ['pizza margerita', 'pizza margherita', 'pizza-margherita'], ['gnochi', 'gnocchi', 'gnocchi'], ['ricota', 'ricotta', 'ricotta'],
  ['mortadela', 'mortadella', 'mortadella'], ['iogurt', 'yogurt', 'gruppo-yogurt'], ['marmelata', 'marmellata', 'marmellata'],
  ['broccolli', 'broccoli', 'broccoli'], ['zuchine', 'zucchine', 'zucchine'], ['spinnaci', 'spinaci', 'spinaci'], ['gelatto', 'gelato', 'gelato'],
  ['cornneto', 'cornetto', 'cornetto'],
];

test('suggestQuery: i refusi del report portano alla voce giusta (e oggi, scritti così, non trovano nulla)', () => {
  for (const [typo, text, id] of TYPOS) {
    assert.deepEqual(matchFoods(typo, FOODS), [], `«${typo}» trova già qualcosa: non è un caso da correggere`);
    const fix = suggestQuery(typo);
    assert.ok(fix, `nessuna correzione per «${typo}»`);
    assert.equal(fix.text, text, typo);
    assert.ok(matchFoods(fix.text, FOODS).slice(0, 2).some(food => food.id === id), `«${typo}» → «${fix.text}»: manca ${id}`);
  }
  assert.ok(TYPOS.length >= 25);
});

test('suggestQuery: ciò che già si trova o è una parola nota non si corregge', () => {
  for (const text of ['pasta', 'mela', 'uova', 'caffe', 'nutella', 'cappuccio', 'petto di pollo', 'pasta 80', '']) assert.equal(suggestQuery(text), null, `«${text}»`);   // «cappuccio» è il cavolo
});

test('suggestQuery: senza nulla di vicino non inventa, e il testo corretto deve trovare qualcosa', () => {
  assert.equal(suggestQuery('xkqzvw'), null);
  assert.equal(suggestQuery('bananna lasange'), null);                       // due parole corrette, ma nessuna voce le ha entrambe
  assert.deepEqual(suggestQuery('petto di polo').changes, [{ from: 'polo', to: 'pollo' }]);
});

test('suggestQuery: i tuoi alimenti entrano nel lessico', () => {
  const mine = [makeCustomFood({ name: 'Zuppetta Bellavista', per100g: { kcal: 50, protein: 2, carbs: 8, fat: 1 } })];
  assert.equal(suggestQuery('zupetta bellavista'), null);                    // senza l'alimento tuo non c'è nulla di vicino
  assert.equal(suggestQuery('zupetta bellavista', mine)?.text, 'zuppetta bellavista');
});

// ---------- nutrienti estesi (schema 3): alimenti personali e dizionario curato ----------
const EXTENDED_KEYS_FOR_TEST = ['fiberG', 'satFatG', 'saltG', 'sugarsG'];

test('alimenti personali: makeCustomFood e normalizeCustomFoods portano i nuovi valori noti, scartano quelli rovinati e non inventano zeri', () => {
  const mine = makeCustomFood({ name: 'Pane di casa', per100g: { kcal: 260, protein: 9, carbs: 49, fat: 3, fiberG: 2.5, saltG: 1.25 } });
  assert.deepEqual(mine.per100g, { kcal: 260, protein: 9, carbs: 49, fat: 3, fiberG: 2.5, saltG: 1.25 });
  const [back] = normalizeCustomFoods(JSON.parse(JSON.stringify([mine])));
  assert.deepEqual(back.per100g, mine.per100g);
  const [dirty] = normalizeCustomFoods([{ ...mine, per100g: { ...mine.per100g, fiberG: 'molte', saltG: -2, sugarsG: null, satFatG: 0.5, potassiumMg: 300 } }]);
  for (const key of ['fiberG', 'saltG', 'sugarsG']) assert.equal(key in dirty.per100g, false, key);
  assert.equal(dirty.per100g.satFatG, 0.5);
  assert.equal(dirty.per100g.potassiumMg, 300);                                                                     // i campi di una versione più nuova non si buttano
  const [plain] = normalizeCustomFoods([makeCustomFood({ name: 'Semplice', per100g: { kcal: 10, protein: 1, carbs: 1, fat: 0 } })]);
  for (const key of EXTENDED_KEYS_FOR_TEST) assert.equal(key in plain.per100g, false, key);
});

test('dizionario curato: i nuovi valori sono facoltativi, ma dove ci sono devono tornare (saturi ≤ grassi, zuccheri ≤ carboidrati, totale ≤ 100 g, sale ≤ 100 g)', () => {
  const problems = [];
  let filled = 0;
  for (const food of LOGGABLE) {
    const values = EXTENDED_KEYS_FOR_TEST.filter(key => food.per100g[key] !== undefined);
    if (values.length > 0) filled++;
    for (const key of extendedMismatches(food.per100g)) problems.push(`${food.id}: ${key} non torna con i macro`);   // le bevande alcoliche restano esenti da 4P+4C+9F: lo controlla il test sopra
    for (const key of values) if (!isPer100Amount(food.per100g[key])) problems.push(`${food.id}: ${key} = ${food.per100g[key]}`);
  }
  assert.deepEqual(problems, []);
  assert.ok(filled >= 0 && filled <= LOGGABLE.length);                                                              // oggi nessuna voce curata li ha: si compilano a poco a poco
});

// ---------- ricette (Fase 3): un alimento tuo che si ricorda gli ingredienti e la porzione ----------
const recipeInput = () => ({
  name: 'Pasta al pomodoro',
  per100g: { kcal: 169.09, protein: 4.36, carbs: 26.18, fat: 5.09, fiberG: 1.18, satFatG: 0.73, saltG: 0.005, sugarsG: 1.09 },
  portions: [{ label: '1 porzione', grams: 55 }],
  recipe: {
    cookedWeightG: 220, servings: 4,
    ingredients: [
      { foodId: 'pasta-cruda', name: 'Pasta (cruda)', grams: 80, kcal: 284, protein: 9.6, carbs: 57.6, fat: 1.2, fiberG: 2.6, satFatG: 0.2, saltG: 0.01, sugarsG: 2.4 },
      { foodId: 'olio', name: 'Olio extravergine', grams: 10, kcal: 88, protein: 0, carbs: 0, fat: 10, fiberG: 0, satFatG: 1.4, saltG: 0, sugarsG: 0 },
    ],
  },
});

test("makeCustomFood con una ricetta: porta valori, porzioni e ingredienti (copie, non gli stessi oggetti); l'id si può dare per la modifica", () => {
  const input = recipeInput();
  const mine = makeCustomFood(input);
  assert.match(mine.id, /^custom-/);
  assert.equal(mine.custom, true);
  assert.deepEqual(mine.per100g, input.per100g);
  assert.deepEqual(mine.portions, input.portions);
  assert.deepEqual(mine.recipe, input.recipe);
  input.recipe.ingredients[0].grams = 1;
  input.portions[0].grams = 1;
  assert.equal(mine.recipe.ingredients[0].grams, 80);                       // nessun oggetto in comune con l'input
  assert.equal(mine.portions[0].grams, 55);
  assert.equal(makeCustomFood(recipeInput(), 'custom-vecchio').id, 'custom-vecchio');
  assert.notEqual(makeCustomFood(recipeInput()).id, makeCustomFood(recipeInput()).id);
});

test('makeCustomFood senza ricetta né porzioni: nessuna chiave in più (gli alimenti tuoi di prima restano com\'erano)', () => {
  const plain = makeCustomFood({ name: 'Semplice', per100g: { kcal: 10, protein: 1, carbs: 1, fat: 0 } });
  assert.deepEqual(Object.keys(plain).sort(), ['custom', 'id', 'name', 'per100g']);
  const empty = makeCustomFood({ name: 'Vuoto', per100g: { kcal: 10, protein: 1, carbs: 1, fat: 0 }, portions: [], recipe: null });
  assert.deepEqual(Object.keys(empty).sort(), ['custom', 'id', 'name', 'per100g']);
});

test("normalizeCustomFoods: una ricetta ben formata fa il giro del disco identica; una rovinata si perde ma l'alimento resta; le porzioni rovinate si scartano una per una", () => {
  const mine = makeCustomFood(recipeInput());
  const [back] = normalizeCustomFoods(JSON.parse(JSON.stringify([mine])));
  assert.deepEqual(back, mine);

  const rottenRecipes = [{ ...mine.recipe, cookedWeightG: 0 }, { ...mine.recipe, ingredients: [] }, { ...mine.recipe, ingredients: [{ ...mine.recipe.ingredients[0], kcal: 'tante' }] }, 'pasta', 5, []];
  for (const recipe of rottenRecipes) {
    const [kept] = normalizeCustomFoods([{ ...mine, recipe }]);
    assert.equal(kept.id, mine.id);
    assert.deepEqual(kept.per100g, mine.per100g);                           // l'alimento si può usare come alimento tuo qualunque
    assert.equal('recipe' in kept, false);
    assert.deepEqual(kept.portions, mine.portions);
  }

  const [mixed] = normalizeCustomFoods([{ ...mine, portions: [{ label: '1 porzione', grams: 55 }, { label: '', grams: 10 }, { label: 'troppa', grams: 5000 }, null, 'x'] }]);
  assert.deepEqual(mixed.portions, [{ label: '1 porzione', grams: 55 }]);
  for (const portions of [[], [{ label: '', grams: 10 }], 'boh', null, undefined, {}]) {
    const [none] = normalizeCustomFoods([{ ...mine, portions }]);
    assert.equal('portions' in none, false, JSON.stringify(portions));
  }
});

test("normalizeCustomFoods: di una ricetta restano solo le chiavi note (anche negli ingredienti); un valore nuovo rovinato di un ingrediente diventa sconosciuto; le porzioni sono al massimo BACKUP.maxPortions", () => {
  const mine = makeCustomFood(recipeInput());
  const dirty = JSON.parse(JSON.stringify(mine));
  dirty.recipe.onclick = 'alert(1)';
  dirty.recipe.ingredients[0].potassiumMg = 300;
  dirty.recipe.ingredients[0].fiberG = 'molte';
  dirty.colour = 'rosso';
  dirty.portions = Array.from({ length: BACKUP.maxPortions + 3 }, (_, i) => ({ label: `porzione ${i}`, grams: 10 + i }));
  const [clean] = normalizeCustomFoods([dirty]);
  assert.equal('onclick' in clean.recipe, false);
  assert.equal('potassiumMg' in clean.recipe.ingredients[0], false);
  assert.equal('fiberG' in clean.recipe.ingredients[0], false);              // sconosciuto, non zero
  assert.equal(clean.recipe.ingredients[1].fiberG, 0);                       // uno zero noto resta zero
  assert.equal('colour' in clean, false);
  assert.equal(clean.portions.length, BACKUP.maxPortions);
});

test('una ricetta è un alimento tuo come gli altri: si cerca per nome, si trova per id, propone la sua porzione (o i grammi dell\'ultima volta) e il diario ne fa una fotografia di soli valori', async () => {
  const mine = makeCustomFood(recipeInput());
  assert.deepEqual((await searchFoods('pasta al pomodoro', [mine])).map(f => f.id).slice(0, 1), [mine.id]);
  assert.equal((await listFoods('', [mine]))[0].recipe.cookedWeightG, 220);   // anche a ricerca vuota, dove ci sono solo gli alimenti tuoi
  assert.equal(findFood(mine.id, [mine]), mine);
  assert.deepEqual(defaultServing(mine), { grams: 55, label: '1 porzione' });
  assert.deepEqual(defaultServing(mine, 120), { grams: 120, label: null });
  const entry = makeEntry(mine, 275);                                         // 275 g = 5 porzioni da 55 g
  assert.equal(entry.foodId, mine.id);
  assert.equal(entry.grams, 275);
  assert.equal(entry.kcal, Math.round((169.09 * 275) / 100));
  assert.equal(entry.fiberG, 3.2);
  assert.deepEqual(Object.keys(entry).sort(), ['carbs', 'fat', 'fiberG', 'foodId', 'grams', 'id', 'kcal', 'name', 'protein', 'saltG', 'satFatG', 'sugarsG']);
});

test('ricerca: la stessa radice non basta, serve la stessa parola (singolare o plurale): «pizza» non trova il Tartufo di pizzo, «parmigiano» non trova la parmigiana', () => {
  assert.ok(!names('pizza').some(name => name.startsWith('Tartufo')), names('pizza').join(' | '));
  assert.equal(names('parmigiano')[0], 'Parmigiano reggiano');
  assert.ok(!names('parmigiano').includes('Parmigiana di melanzane'), names('parmigiano').join(' | '));   // i piatti col parmigiano sì, la parmigiana no
  assert.ok(names('mele').includes('Mela') && names('uova').includes('Uovo intero'));   // plurali e irregolari restano
  const foods = ['Pizzoccheri', 'Pizza', 'Tartufo di pizzo'].map(mk);
  assert.deepEqual(names('pizza', foods), ['Pizza']);
  assert.deepEqual(names('pizz', foods), ['Pizzoccheri', 'Pizza', 'Tartufo di pizzo']);   // scritto a metà: tutti, inizio del nome prima
});

test('ricerca: le parole intere altrove nel nome vengono prima di un nome che inizia con la query scritta a metà («mela»: le mele prima delle melanzane)', () => {
  const found = names('mela');
  assert.equal(found[0], 'Mela');
  for (const apple of ['Succo di mela', 'Torta di mele', 'Strudel di mele']) assert.ok(found.indexOf(apple) < found.indexOf('Melanzane'), found.join(' | '));
  const foods = ['Melanzane', 'Succo di mela'].map(mk);
  assert.deepEqual(names('mela', foods), ['Succo di mela', 'Melanzane']);
});

test('ricerca: a parità di livello vengono prima gli alimenti registrati di recente (anche un tipo di un gruppo), ma non scavalcano un livello migliore', () => {
  const foods = ['Pollo alla cacciatora', 'Pollo arrosto', 'Insalata di pollo'].map(mk);
  const order = used => matchFoods('pollo', foods, { used: new Set(used) }).map(food => food.name);
  assert.deepEqual(order([]), ['Pollo alla cacciatora', 'Pollo arrosto', 'Insalata di pollo']);
  assert.deepEqual(order(['Pollo arrosto']), ['Pollo arrosto', 'Pollo alla cacciatora', 'Insalata di pollo']);
  assert.deepEqual(order(['Insalata di pollo']), ['Pollo alla cacciatora', 'Pollo arrosto', 'Insalata di pollo']);   // livello peggiore: resta dopo
  const group = GROUPS.find(food => food.name === 'Latte');
  const withLatte = matchFoods('latte', FOODS, { used: new Set([group.variants[1].id]) });
  assert.equal(withLatte[0].name, 'Latte');
});

// ---------- «Già usati» (Fitkia 2.0): ciò che mangi di solito prima di tutto il resto, anche se è un prodotto di marca ----------
test('matchUsed: gli alimenti registrati di recente che la ricerca nomina, dal livello migliore e poi dal più usato', () => {
  const used = ['Yogurt greco (Fage)', 'Torta allo yogurt', 'Mela', 'Yogurt bianco (Müller)'].map(mk);
  const found = (query, list = used, limit) => matchUsed(query, list, FOODS, limit).map(food => food.name);
  assert.deepEqual(found('yogurt'), ['Yogurt greco (Fage)', 'Yogurt bianco (Müller)', 'Torta allo yogurt']);
  assert.deepEqual(found('yogurt greco'), ['Yogurt greco (Fage)']);
  assert.deepEqual(found('YÓGURT'), ['Yogurt greco (Fage)', 'Yogurt bianco (Müller)', 'Torta allo yogurt']);   // accenti e maiuscole non contano
  assert.deepEqual(found('yogurt', used, 2), ['Yogurt greco (Fage)', 'Yogurt bianco (Müller)']);
  assert.deepEqual(found(''), []);                                                                           // senza ricerca ci sono già i Recenti
  assert.deepEqual(found('mozzarella'), []);
  assert.deepEqual(matchUsed('yogurt', [], FOODS), []);
});

test('matchUsed: se il dizionario ha la parola intera, un alimento usato che la contiene solo a metà non passa davanti («mela» non porta in cima le melanzane)', () => {
  const used = ['Melanzane', 'Mela'].map(mk);
  assert.deepEqual(matchUsed('mela', used, FOODS).map(food => food.name), ['Mela']);
  assert.deepEqual(matchUsed('mel', used, FOODS).map(food => food.name), ['Melanzane', 'Mela']);              // scritto a metà: tutti e due, dal più usato
});

test('matchUsed: un tipo di un gruppo si trova anche con i sinonimi del gruppo («spaghetti» → la pasta cruda che mangi sempre) e torna l\'alimento com\'è', () => {
  const pasta = findFood('pasta');
  assert.deepEqual(matchUsed('spaghetti', [pasta], FOODS), [pasta]);
  assert.equal(matchUsed('spaghetti', [pasta], FOODS)[0], pasta);
});

test('firstMatches: il tetto delle righe vale per gli alimenti comuni; i tuoi ci sono sempre tutti, nell\'ordine di prima', () => {
  const common = Array.from({ length: 5 }, (_, i) => ({ id: `c${i}`, name: `Comune ${i}` })), mine = id => ({ id, name: id, custom: true });
  const found = [common[0], mine('a'), common[1], common[2], common[3], mine('b'), common[4]];
  assert.deepEqual(firstMatches(found, 2).map(food => food.id), ['c0', 'a', 'c1', 'b']);
  assert.deepEqual(firstMatches(found, 10), found);
});

test('un piatto di pasta si trova anche con il formato («spaghetti» → Pasta al pomodoro), ma solo scritto intero e senza fingere che sia un suo sinonimo', () => {
  const find = query => matchFoods(query, FOODS).find(food => food.id === 'pasta-pomodoro');
  assert.ok(find('spaghetti'));
  assert.equal(find('spaghetti').matchedAlias, undefined);
  assert.equal(find('spagh'), undefined);
});

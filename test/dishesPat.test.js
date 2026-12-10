// Piatti e prodotti dall'elenco PAT (src/data/dishesPat.js): ogni voce dell'elenco ha il suo esito, i valori vengono dal CREA o da una ricetta,
// i nomi alternativi portano alla voce giusta e i nuovi piatti si trovano.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FOODS, findFood, matchFoods, addAliases } from '../src/data/foods.js';
import { PAT_INGREDIENTS, PAT_DISHES, PAT_ALIASES } from '../src/data/dishesPat.js';
import { parseQuery } from '../src/data/searchText.js';

const ROWS = readFileSync(new URL('../docs/superpowers/specs/2026-12-09-piatti-pat-elenco.tsv', import.meta.url), 'utf8')
  .trim().split('\n').slice(1).map(line => { const [name, outcome, id, reason] = line.split('\t'); return { name, outcome, id, reason }; });
const top = (text, count = 3) => matchFoods(parseQuery(text).text, FOODS).slice(0, count).map(food => food.matchedVariantId ?? food.id);

test('elenco PAT: tutte le 823 voci hanno un esito; inserite, già presenti e nomi alternativi puntano a una voce che esiste, gli scarti dicono perché', () => {
  assert.equal(ROWS.length, 823);
  const counts = {};
  for (const row of ROWS) {
    counts[row.outcome] = (counts[row.outcome] ?? 0) + 1;
    if (row.outcome === 'scartato') assert.ok(row.reason, row.name);
    else assert.ok(findFood(row.id), `${row.name}: «${row.id}» non esiste`);
  }
  assert.deepEqual(Object.keys(counts).sort(), ['già presente', 'inserito', 'nome alternativo', 'scartato']);
  // ogni voce inserita è davvero nuova, in dishesPat.js
  const own = new Set([...PAT_INGREDIENTS, ...PAT_DISHES].map(food => food.id));
  for (const row of ROWS.filter(r => r.outcome === 'inserito')) assert.ok(own.has(row.id), row.name);
});

test('elenco PAT: gli ingredienti nuovi hanno i valori della scheda CREA, i piatti sono calcolati dalla ricetta (senza sale)', () => {
  for (const food of PAT_INGREDIENTS) assert.match(findFood(food.id).source, /^CREA \d{6}$/, food.id);
  assert.deepEqual(findFood('pecorino-stagionato').per100g, { kcal: 404, protein: 28.8, carbs: 0.2, fat: 32, fiberG: 0, sugarsG: 0.2, saltG: 4.5 });   // 1800 mg di sodio
  assert.ok(!('saltG' in findFood('soppressata').per100g));   // la scheda 110740 non ha il sodio: sconosciuto, mai 0
  for (const dish of PAT_DISHES) {
    const food = findFood(dish.id);
    assert.equal(food.source, 'ricetta', dish.id);
    assert.ok(!('saltG' in food.per100g), dish.id);
    assert.ok(food.per100g.kcal > 0 && food.per100g.kcal < 700, `${dish.id}: ${food.per100g.kcal} kcal`);
    assert.ok(food.portions.length > 0 && food.portions.every(p => p.grams > 0), dish.id);
  }
  // Confetti: 35 g di mandorle e 65 g di zucchero, nessuna cottura.
  const kcal = (findFood('mandorle').per100g.kcal * 35 + findFood('zucchero').per100g.kcal * 65) / 100;
  assert.equal(findFood('confetti').per100g.kcal, Math.round(kcal));
});

test('elenco PAT: i primi hanno il piatto di casa e quello del ristorante, i dolci a pezzi le loro porzioni', () => {
  for (const id of ['panissa-vercellese', 'casoncelli', 'tortelloni-ricotta', 'pisarei-e-faso', 'maccu-di-fave', 'polenta-taragna']) {
    assert.deepEqual(findFood(id).portions.map(p => p.label), ['1 piatto', '1 piatto al ristorante'], id);
  }
  assert.deepEqual(findFood('krumiri').portions, [{ label: '3 krumiri', grams: 30 }, { label: '1 krumiro', grams: 10 }]);
  assert.deepEqual(findFood('fiori-di-zucca-fritti').portions[1], { label: '1 fiore', grams: 33 });
});

test('elenco PAT: i nomi alternativi si aggiungono alla voce che c\'è già (anche ai tipi di un gruppo) e un id sbagliato si ferma subito', () => {
  const byId = new Map(FOODS.flatMap(food => [[food.id, food], ...(food.variants ?? []).map(variant => [variant.id, variant])]));
  for (const [id, aliases] of Object.entries(PAT_ALIASES)) for (const alias of aliases) assert.ok(byId.get(id).aliases.includes(alias), `${id}: ${alias}`);
  const foods = [{ id: 'a', name: 'A', aliases: ['x'] }, { id: 'g', name: 'G', variants: [{ id: 'g1', label: 'Uno' }] }];
  addAliases(foods, { a: ['x', 'y'], g1: ['z'] });
  assert.deepEqual(foods[0].aliases, ['x', 'y']);
  assert.deepEqual(foods[1].variants[0].aliases, ['z']);
  assert.throws(() => addAliases(foods, { nessuno: ['w'] }), /non esiste/);
});

// [ciò che si scrive, la voce attesa tra i primi 3]
const CASES = [
  ['panissa', 'panissa-vercellese'], ['polenta taragna', 'polenta-taragna'], ['casoncelli', 'casoncelli'], ['riso alla pilota', 'riso-alla-pilota'],
  ['strangolapreti', 'strangolapreti'], ['cjalsons', 'cjalsons'], ['gnocchi di susine', 'gnocchi-di-susine'], ['orzotto', 'orzotto'], ['testaroli', 'testaroli-al-pesto'],
  ['tortelloni ricotta e spinaci', 'tortelloni-ricotta'], ['pisarei e fasò', 'pisarei-e-faso'], ['tortelli di patate', 'tortelli-di-patate'], ['gnudi', 'gnudi'],
  ['fettuccine alla papalina', 'fettuccine-papalina'], ['cavatelli cozze e fagioli', 'cavatelli-cozze-fagioli'], ['anelletti al forno', 'anelletti-al-forno'],
  ['spaghetti alla carrettiera', 'pasta-carrettiera'], ['cous cous alla trapanese', 'cous-cous-trapanese'], ['maccu di fave', 'maccu-di-fave'], ['pane frattau', 'pane-frattau'],
  ['carbonada', 'carbonada-valdostana'], ['cotoletta alla valdostana', 'costoletta-valdostana'], ['fonduta', 'fonduta-valdostana'], ['cima alla genovese', 'cima-alla-genovese'],
  ['coniglio alla ligure', 'coniglio-alla-ligure'], ['stoccafisso accomodato', 'stoccafisso-accomodato'], ['peposo', 'peposo'], ['coniglio in porchetta', 'coniglio-in-porchetta'],
  ['polenta con le spuntature', 'polenta-spuntature'], ['abbacchio alla cacciatora', 'abbacchio-cacciatora'], ['agnello cacio e uova', 'agnello-cacio-e-ova'],
  ['pallotte cacio e ova', 'pallotte-cacio-e-ova'], ['bombette', 'bombette'], ['pesce spada alla ghiotta', 'pesce-spada-ghiotta'], ['farsumagru', 'falsomagro'],
  ['agnello con carciofi', 'agnello-carciofi'], ['fiori di zucca fritti', 'fiori-di-zucca-fritti'], ['sciatt', 'sciatt'], ['peperoni e patate', 'pipi-e-patate'],
  ['frisella', 'frisella-pomodoro'], ['sardenaira', 'sardenaira'], ['torta al testo', 'torta-al-testo'], ['scaccia ragusana', 'scaccia-ragusana'],
  ['taralli sugna e pepe', 'taralli-sugna-pepe'], ['mostarda di cremona', 'mostarda'], ['krumiri', 'krumiri'], ['paste di meliga', 'paste-di-meliga'],
  ['gianduiotti', 'gianduiotti'], ['marron glacé', 'marron-glace'], ['torta paradiso', 'torta-paradiso'], ['torta di grano saraceno', 'torta-grano-saraceno'],
  ['fritole', 'fritole'], ['zaleti', 'zaleti'], ['gubana', 'gubana'], ['pandolce', 'pandolce'], ['canestrelli', 'canestrelli'], ['schiacciata con l\'uva', 'schiacciata-uva'],
  ['zuccotto', 'zuccotto'], ['crema fritta', 'cremini-fritti'], ['ciambelline al vino', 'ciambelline-al-vino'], ['mostaccioli', 'mostaccioli'],
  ['crostata ricotta e visciole', 'crostata-ricotta-visciole'], ['parrozzo', 'parrozzo'], ['bocconotti', 'bocconotti'], ['pizzelle', 'ferratelle'], ['confetti', 'confetti'],
  ['roccocò', 'roccoco'], ['buccellato', 'buccellato'], ['biancomangiare', 'biancomangiare'], ['gelo di mellone', 'gelo-di-mellone'], ['iris', 'iris-fritta'], ['pardulas', 'pardulas'],
  ['pecorino sardo', 'pecorino-stagionato'], ['pecorino siciliano', 'pecorino-siciliano'], ['soppressata', 'soppressata'], ['ciccioli', 'ciccioli'], ['cardi', 'cardi'],
  // nomi alternativi su voci che c'erano già
  ['prosciutto di parma', 'prosciutto-crudo'], ['san daniele', 'prosciutto-crudo'], ['mortadella bologna', 'mortadella'], ['salame felino', 'salame'],
  ['coppa piacentina', 'coppa'], ['radicchio di treviso', 'radicchio'], ['cipolla di tropea', 'cipolle'], ['tajarin', 'tagliatelle-burro-salvia'], ['vincisgrassi', 'lasagne'],
  ['brodetto', 'cacciucco'], ['cappelletti', 'tortellini-brodo'], ['galani', 'chiacchiere-di-carnevale'], ['braciole al ragù', 'braciole-al-sugo'],
];

test(`elenco PAT: per almeno 9 ricerche su 10 la voce attesa è nei primi 3 risultati (${CASES.length} ricerche)`, () => {
  const misses = CASES.filter(([text, id]) => !top(text).includes(id)).map(([text, id]) => `«${text}»: atteso ${id}, usciti ${top(text).join(' | ')}`);
  assert.ok(misses.length <= CASES.length * 0.1, misses.join('\n'));
  if (misses.length) console.log(`# voci PAT fuori dai primi 3:\n  ${misses.join('\n  ')}`);
});

test('elenco PAT: le ricerche semplici restano quelle di prima', () => {
  assert.equal(top('pecorino')[0], 'pecorino-romano');
  assert.equal(top('salame')[0], 'salame');
  assert.equal(top('prosciutto crudo')[0], 'prosciutto-crudo');
  assert.equal(top('polenta')[0], 'polenta-cotta');
  assert.equal(top('mela')[0], 'mela');
});

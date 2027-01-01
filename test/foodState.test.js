// A crudo, da cotto o piatto pronto (data/foodState.js): 80 g di pasta cruda sono 282 kcal, 80 g di pasta cotta 126. Chi pesa deve sapere quale dei due pesi vale.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOODS, flatFoods, findFood, makeCustomFood } from '../src/data/foods.js';
import { bigFood } from '../src/data/bigDictionary.js';
import { foodState, stateHint, stateTag, listedIds } from '../src/data/foodState.js';

const stateOf = id => foodState(findFood(id));
const all = (ids, state) => { for (const id of ids) { assert.ok(findFood(id), `${id} non esiste`); assert.equal(stateOf(id), state, id); } };

test('pasta, riso, cereali e legumi: vale lo stato scritto nel nome o nel tipo', () => {
  all(['pasta', 'pasta-integrale', 'pasta-uovo', 'pasta-legumi', 'riso-bianco', 'riso-venere', 'quinoa', 'couscous', 'farro', 'orzo', 'miglio', 'farina-polenta', 'lenticchie-secche', 'ceci-secchi', 'fave-secche'], 'raw');
  all(['pasta-cotta', 'pasta-integrale-cotta', 'riso-cotto', 'riso-integrale-cotto', 'couscous-cotto', 'polenta-cotta', 'lenticchie', 'ceci', 'fagioli', 'piselli', 'patate-lesse', 'castagne-lesse', 'barbabietola', 'cardi'], 'cooked');
  all(['fagioli-scatola', 'ceci-scatola', 'lenticchie-scatola', 'mais-dolce', 'lupini', 'tonno-olio', 'tonno-naturale'], 'drained');
});

test('carne, pesce, verdure da cuocere, gnocchi e pasta ripiena: il dizionario li dà a crudo e ora lo dice', () => {
  all(['petto-pollo', 'coscia-pollo', 'coscia-pollo-pelle', 'petto-tacchino', 'manzo-magro', 'macinato-manzo', 'lonza-maiale', 'salsiccia', 'vitello', 'filetto-manzo', 'agnello', 'anatra', 'trippa'], 'raw');
  all(['salmone', 'merluzzo', 'orata', 'gamberi', 'cozze', 'tonno-fresco', 'baccala', 'stoccafisso', 'triglia'], 'raw');
  all(['patate', 'broccoli', 'zucchine', 'spinaci', 'melanzane', 'porcini', 'fagiolini', 'carciofi', 'piselli-surgelati'], 'raw');
  all(['gnocchi', 'tortellini', 'ravioli'], 'raw');
  all(['petto-pollo-cotto', 'pollo-arrosto', 'bistecca-manzo', 'hamburger-manzo', 'patate-forno', 'pure-patate', 'verdure-grigliate', 'uovo-sodo'], 'cooked');
});

test('ciò che si mangia com\'è non ha uno stato da dire: pane, frutta, latticini, salumi, insalata, dolci', () => {
  all(['pane-bianco', 'mela', 'latte-ps', 'prosciutto-crudo', 'prosciutto-cotto', 'bresaola', 'lattuga', 'pomodori', 'biscotti-secchi', 'panna-cotta', 'fichi-secchi', 'ricotta', 'fette-biscottate', 'salmone-affumicato', 'nutella-biscuits'], null);
  assert.equal(foodState(null), null);
  assert.equal(foodState({}), null);
});

test('un piatto si pesa come si mangia: 300 g di pasta al pomodoro, non 80 g di pasta', () => {
  all(['pasta-pomodoro', 'pasta-carbonara', 'lasagne', 'risotto-milanese', 'minestrone', 'pasta-forno', 'zuppa-legumi', 'spezzatino', 'insalata-riso', 'pollo-alla-cacciatora', 'pasta-con-la-ricotta'], 'ready');
  all(['pizza-margherita', 'big-mac', 'tiramisu', 'torta-di-mele', 'cannolo'], null);   // un pezzo, una fetta, un panino: nessuno lo pesa a crudo
});

test('prodotti di marca: a crudo la pasta e i legumi secchi, sgocciolati quelli in scatola; il resto non si indovina', () => {
  const brand = (name, kcal) => foodState(bigFood({ code: '8076800195057', name, brand: 'Prova', per100g: { kcal, protein: 10, carbs: 20, fat: 1 }, serving: 0 }));
  assert.equal(brand('Spaghetti n.5', 359), 'raw');
  assert.equal(brand('Riso Carnaroli', 350), 'raw');
  assert.equal(brand('Lenticchie di Castelluccio', 320), 'raw');
  assert.equal(brand('Ceci lessati', 110), 'drained');
  assert.equal(brand('Penne al pomodoro surgelate', 140), null);
  assert.equal(brand('Petto di pollo', 110), null);                 // può essere crudo o già arrosto: non si sa
  assert.equal(brand('Yogurt greco', 59), null);
});

test('un alimento tuo non dice nulla (l\'etichetta la conosci tu); una ricetta è un piatto pronto', () => {
  const per100g = { kcal: 110, protein: 23, carbs: 0, fat: 1 };
  assert.equal(foodState(makeCustomFood({ name: 'Pollo di Chiara', per100g })), null);
  const recipe = { ingredients: [{ foodId: 'pasta', name: 'Pasta (Cruda)', grams: 80, kcal: 282, protein: 8.7, carbs: 63, fat: 1.1 }], cookedWeightG: 200, servings: 1 };
  assert.equal(foodState(makeCustomFood({ name: 'Pasta di casa', per100g, recipe })), 'ready');
});

test('la riga della ricerca scrive «a crudo» o «da cotto» solo se il titolo non lo dice già', () => {
  assert.equal(stateTag(findFood('petto-tacchino'), 'Petto di tacchino'), 'a crudo');
  assert.equal(stateTag(findFood('pasta'), 'Pasta'), 'a crudo');                       // il gruppo «Pasta» propone la cruda: la riga lo dice
  assert.equal(stateTag(findFood('pasta'), 'Pasta (Cruda)'), '');
  assert.equal(stateTag(findFood('pasta-cotta'), 'Pasta · Cotta'), '');
  assert.equal(stateTag(findFood('pollo-arrosto'), 'Pollo · Arrosto'), '');
  assert.equal(stateTag(findFood('lenticchie-secche'), 'Lenticchie (secche)'), '');
  assert.equal(stateTag(findFood('patate-forno'), 'Patate al forno'), '');
  assert.equal(stateTag(findFood('pasta-pomodoro'), 'Pasta al pomodoro'), '');
  assert.equal(stateTag(findFood('mela'), 'Mela'), '');
});

test('accanto ai grammi una frase sola, senza imperativi', () => {
  assert.equal(stateHint(findFood('pasta')), 'Peso a crudo, prima della cottura.');
  assert.equal(stateHint(findFood('riso-cotto')), 'Peso da cotto, dopo la cottura.');
  assert.equal(stateHint(findFood('ceci-scatola')), 'Peso sgocciolato, senza il liquido.');
  assert.equal(stateHint(findFood('pasta-pomodoro')), 'Peso del piatto pronto, come lo mangi.');
  assert.equal(stateHint(findFood('mela')), '');
});

test('gli elenchi: ogni id esiste, nessuno sta in due elenchi e nessuno smentisce il proprio nome', () => {
  const known = new Set(flatFoods(FOODS).map(food => food.id));
  const ids = listedIds();
  assert.deepEqual(ids.filter(id => !known.has(id)), []);
  assert.equal(new Set(ids).size, ids.length);
  for (const food of flatFoods(FOODS)) {
    if (/\((?:[^)]* )?crud[oaie]\)/i.test(food.name)) assert.equal(foodState(food), 'raw', food.name);
    if (/\((?:[^)]* )?cott[oaie]\)/i.test(food.name)) assert.equal(foodState(food), 'cooked', food.name);
  }
});

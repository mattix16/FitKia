// Piatti comuni senza marchio (src/data/dishes.js): da dove vengono i valori, come si calcolano quelli delle ricette, porzioni e ricerca.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOODS, findFood, matchFoods, dishFromRecipe, resolveFoodVariant } from '../src/data/foods.js';
import { CREA_DISHES, RECIPE_DISHES } from '../src/data/dishes.js';
import { CREA_INGREDIENTS, ITALY_DISHES } from '../src/data/dishesItaly.js';
import { parseQuery } from '../src/data/searchText.js';

const DISHES = [...CREA_DISHES, ...RECIPE_DISHES, ...ITALY_DISHES].map(dish => findFood(dish.id));

test('piatti: ce ne sono tanti, e ognuno dice da dove vengono i suoi valori (scheda CREA o ricetta calcolata)', () => {
  assert.ok(CREA_DISHES.length >= 60, `${CREA_DISHES.length} piatti CREA`);
  assert.ok(RECIPE_DISHES.length + ITALY_DISHES.length >= 330, `${RECIPE_DISHES.length + ITALY_DISHES.length} piatti calcolati`);
  for (const food of CREA_INGREDIENTS) assert.match(findFood(food.id).source, /^CREA \d{6}$/, food.id);
  for (const dish of DISHES) {
    assert.ok(dish, 'ogni piatto si trova per id');
    assert.match(dish.source, /^(CREA (PC|PE)\d{4}|CREA 1190\d0|ricetta)$/, dish.id);
  }
});

test('piatti CREA: il sale viene dal sodio della scheda (× 2,5), e dove la scheda non lo dà resta sconosciuto, mai 0', () => {
  assert.deepEqual(findFood('pasta-carbonara').per100g, { kcal: 245, protein: 10.8, carbs: 28.4, fat: 10.3, fiberG: 1.2, sugarsG: 1, saltG: 1.3 });
  assert.equal(findFood('pasta-fagioli').per100g.saltG, 1.4);           // 564 mg di sodio
  assert.ok(!('saltG' in findFood('lasagne').per100g));                // la scheda PC0048 non ha il sodio
  assert.ok(!('fiberG' in findFood('nachos').per100g));                // con i carboidrati CREA la fibra supererebbe i 100 g: sconosciuta
});

test('piatti calcolati: la somma degli ingredienti diviso il peso del piatto finito', () => {
  // Pasta all'arrabbiata: 180 g di pasta cotta, 100 g di pelati, 10 g d'olio, 2 g d'aglio; il sugo restringe: 270 g di piatto.
  const pasta = findFood('pasta-cotta').per100g, pelati = findFood('pelati').per100g, olio = findFood('olio-evo').per100g, aglio = findFood('aglio').per100g;
  const kcal = (pasta.kcal * 180 + pelati.kcal * 100 + olio.kcal * 10 + aglio.kcal * 2) / 100;
  assert.equal(findFood('pasta-arrabbiata').per100g.kcal, Math.round((kcal / 270) * 100));
  // Senza `cooked` il peso è la somma; l'acqua pesa ma non ha kcal; un ingrediente che non esiste ferma tutto.
  const lookup = id => findFood(id);
  const plain = dishFromRecipe({ id: 'x', name: 'X', recipe: [['zucchero', 50], ['acqua', 50]] }, lookup);
  assert.deepEqual(plain.per100g, { kcal: 196, protein: 0, carbs: 50, fat: 0 });
  assert.deepEqual(plain.portions, [{ label: '1 porzione', grams: 100 }, { label: '1 porzione al ristorante', grams: 130 }]);
  assert.throws(() => dishFromRecipe({ id: 'y', name: 'Y', recipe: [['ingrediente-che-non-c-e', 10]] }, lookup), /ingrediente sconosciuto/);
});

test('piatti calcolati: niente sale (quello da cucina non è negli ingredienti) e nessun valore inventato', () => {
  for (const dish of DISHES.filter(d => d.source === 'ricetta')) {
    assert.ok(!('saltG' in dish.per100g), dish.id);
    assert.ok(!('recipe' in dish), `${dish.id}: un piatto del dizionario non è una «ricetta tua»`);
  }
});

test('porzioni realistiche: i primi hanno il piatto di casa e quello del ristorante, le pizze la pizza intera e la fetta', () => {
  for (const id of ['pasta-carbonara', 'pasta-puttanesca', 'risotto-zucca', 'gnocchi-sorrentina', 'tortellini-ragu']) {
    const [home, restaurant] = findFood(id).portions;
    assert.equal(home.label, '1 piatto', id);
    assert.equal(restaurant.label, '1 piatto al ristorante', id);
    assert.ok(restaurant.grams > home.grams * 1.3, id);
  }
  for (const id of ['pizza-margherita', 'pizza-capricciosa', 'pizza-wurstel-patatine']) {
    const [whole, slice] = findFood(id).portions;
    assert.equal(whole.label, '1 pizza', id);
    assert.equal(slice.label, '1 fetta (1/6)', id);
    assert.equal(slice.grams, Math.round(whole.grams / 6), id);
  }
  assert.deepEqual(findFood('pizza-capricciosa').portions[0], { label: '1 pizza', grams: 520 });   // 400 g di margherita + 120 g di farcitura
});

/** Il primo risultato del dizionario curato per ciò che si scrive (come nel pannello: quantità e articoli tolti). */
const shown = food => (food.matchedVariantId ? `${food.name} · ${resolveFoodVariant(food, food.matchedVariantId).label}` : food.name);
const top = (text, count = 3) => matchFoods(parseQuery(text).text, FOODS).slice(0, count).map(shown);

// [ciò che si scrive, il piatto atteso tra i primi 3]
const CASES = [
  ['carbonara', 'Pasta alla carbonara'], ['spaghetti alla carbonara', 'Pasta alla carbonara'], ['amatriciana', "Pasta all'amatriciana"],
  ["penne all'arrabbiata", "Pasta all'arrabbiata"], ['pasta al sugo', 'Pasta al pomodoro'], ['spaghetti al pomodoro', 'Pasta al pomodoro'],
  ['pasta in bianco', 'Pasta burro e parmigiano'], ['pasta al salmone', 'Pasta al salmone'], ['pasta zucchine e gamberi', 'Pasta zucchine e gamberi'],
  ['tagliatelle al ragù', 'Tagliatelle al ragù'], ['tortellini panna e prosciutto', 'Tortellini panna e prosciutto'], ['gnocchi alla sorrentina', 'Gnocchi alla sorrentina'],
  ['risotto alla zucca', 'Risotto alla zucca'], ['riso in bianco', 'Riso burro e parmigiano'], ['pasta e ceci', 'Pasta e ceci'], ['minestrina', 'Pastina in brodo'],
  ['lasagna', 'Lasagne alla bolognese'], ['pizza capricciosa', 'Pizza capricciosa'], ['quattro stagioni', 'Pizza capricciosa'],
  ['pizza wurstel e patatine', 'Pizza wurstel e patatine'], ['pizza tonno e cipolla', 'Pizza tonno e cipolla'], ['pizza bufala', 'Pizza bufala'],
  ['polpette al sugo', 'Polpette al sugo'], ['pollo e patate', 'Pollo al forno con patate'], ['tagliata', 'Tagliata di manzo'], ['branzino al forno', 'Spigola al cartoccio'],
  ['insalata di mare', 'Insalata di mare'], ['impepata di cozze', 'Impepata di cozze'], ['uova fritte', 'Uova al tegamino'], ['frittata', 'Frittata'],
  ['spinaci ripassati', 'Spinaci ripassati'], ['friarielli', 'Friarielli in padella'], ['insalata mista condita', 'Insalata mista condita'],
  ['panino con la cotoletta', 'Panino con la cotoletta'], ['toast', 'Toast prosciutto e formaggio'], ['piadina squacquerone', 'Piadina crudo, squacquerone e rucola'],
  ['porridge', "Porridge d'avena"], ['cappuccino e brioche', 'Cappuccino e cornetto'], ['pane e nutella', 'Pane e crema di nocciole'],
  ['tagliere', 'Tagliere di salumi e formaggi'], ['profiteroles', 'Profiteroles'], ['crepe alla nutella', 'Crêpe alla crema di nocciole'],
  ['poke', 'Poke al salmone'], ['pollo alle mandorle', 'Pollo alle mandorle'], ['ravioli cinesi', 'Ravioli cinesi al vapore'], ['kebab al piatto', 'Kebab (solo carne)'],
  ['carciofi alla romana', 'Carciofi alla romana'], ['pan di spagna', 'Pan di Spagna'], ['1 piatto di carbonara', 'Pasta alla carbonara'],
  // piatti tipici, regione per regione
  ['bagna cauda', 'Bagna cauda con verdure'], ['canederli', 'Canederli in brodo'], ['cassoeula', 'Cassoeula'], ['risi e bisi', 'Risi e bisi'], ['sarde in saor', 'Sarde in saor'],
  ['fegato alla veneziana', 'Fegato alla veneziana'], ['jota', 'Jota'], ['frico', 'Frico con patate'], ['tortelli di zucca', 'Tortelli di zucca'], ['passatelli', 'Passatelli in brodo'],
  ['erbazzone', 'Erbazzone'], ['crescione', 'Crescione pomodoro e mozzarella'], ['pansoti', 'Pansoti alla salsa di noci'], ['torta pasqualina', 'Torta pasqualina'],
  ['pici all\'aglione', "Pici all'aglione"], ['pappa al pomodoro', 'Pappa al pomodoro'], ['cacciucco', 'Cacciucco'], ['zuppa di pesce', 'Cacciucco'], ['bistecca alla fiorentina', 'Bistecca alla fiorentina'],
  ['lampredotto', 'Panino col lampredotto'], ['pasta alla norcina', 'Pasta alla norcina'], ['arrosticini', 'Arrosticini'], ['trippa alla romana', 'Trippa alla romana'],
  ['abbacchio', 'Abbacchio a scottadito'], ['carciofi alla giudia', 'Carciofi alla giudia'], ['puntarelle', 'Puntarelle alla romana'], ['pasta alla genovese', 'Pasta alla genovese'],
  ['pizza fritta', 'Pizza fritta'], ['spaghetti alla nerano', 'Pasta alla Nerano'], ['scarola', 'Scarola alla napoletana'], ['sartù', 'Sartù di riso'], ['tiella', 'Riso, patate e cozze'],
  ['focaccia barese', 'Focaccia barese'], ['pittule', 'Pittule'], ['fave e cicoria', 'Fave e cicoria'], ['ciceri e tria', 'Ciceri e tria'], ['cartellate', 'Cartellate'],
  ['panelle', 'Panelle'], ['sfincione', 'Sfincione'], ['pasta con le sarde', 'Pasta con le sarde'], ['pasta \'ncasciata', "Pasta 'ncasciata"], ['stoccafisso alla messinese', 'Stoccafisso alla messinese'],
  ['culurgiones', 'Culurgiones al pomodoro'], ['malloreddus', 'Malloreddus alla campidanese'], ['seadas', 'Seadas'], ['fregola', 'Fregola con le arselle'],
  ['penne alla vodka', 'Pasta alla vodka'], ['uova in purgatorio', 'Uova al pomodoro'], ['krapfen', 'Bombolone alla crema'], ['zuppa inglese', 'Zuppa inglese'], ['sbrisolona', 'Torta sbrisolona'],
];

test(`ricerca dei piatti: per almeno 9 ricerche su 10 il piatto atteso è nei primi 3 risultati (${CASES.length} ricerche)`, () => {
  const misses = CASES.filter(([text, expected]) => !top(text).includes(expected)).map(([text, expected]) => `«${text}»: atteso «${expected}», usciti ${top(text).join(' | ')}`);
  assert.ok(misses.length <= CASES.length * 0.1, misses.join('\n'));
  if (misses.length) console.log(`# piatti fuori dai primi 3:\n  ${misses.join('\n  ')}`);
});

test('ricerca: le ricerche semplici restano quelle di prima (i piatti non scavalcano l\'alimento base)', () => {
  assert.equal(top('pasta')[0], 'Pasta');
  assert.equal(top('spaghetti')[0], 'Pasta');
  assert.equal(top('riso')[0], 'Riso');
  assert.equal(top('pizza')[0], 'Pizza margherita');
  assert.equal(top('gnocchi')[0], 'Gnocchi di patate');
  assert.equal(top('salmone')[0], 'Salmone');
  assert.equal(top('pollo')[0], 'Pollo');
  assert.equal(top('trippa')[0], 'Trippa alla fiorentina');
  assert.equal(top('frittata')[0], 'Frittata');
});

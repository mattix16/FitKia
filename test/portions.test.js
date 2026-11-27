// src/data/portions.js: la porzione tipica dei prodotti di marca che non ne hanno una (l'83% del dizionario grande) e il tetto alle porzioni dichiarate assurde
// («De Cecco Spaghetti · 200 g»). Il «+» non deve più proporre 100 g di fette biscottate (circa 11 fette).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { typicalPortion, portionFor } from '../src/data/portions.js';

const grams = (name, kcal) => typicalPortion(name, kcal)?.grams ?? null;

test('typicalPortion: pasta e cereali secchi in chicco 80 g, pasta ripiena 125 g, gnocchi 150 g', () => {
  for (const [name, kcal] of [['Spaghetti N. 12', 356], ['De Cecco Spaghetti Nr. 12', 351], ['Penne rigate', 359], ['Farfalle Rigate N°66', 351], ['Pasta di semola', 350], ['Mezze maniche', 355],
    ['Riso Carnaroli', 340], ['Riso basmati', 350], ['Couscous', 360], ['Cous cous integrale', 355], ['Farro perlato', 340], ['Quinoa', 368], ['Orzo perlato', 350]]) assert.equal(grams(name, kcal), 80, name);
  for (const [name, kcal] of [['Tortellini al prosciutto', 260], ['Ravioli di ricotta e spinaci', 230], ['Agnolotti', 250]]) assert.equal(grams(name, kcal), 125, name);
  assert.equal(grams('Gnocchi di patate', 150), 150);
});

test('typicalPortion: pasta e riso già cotti, paste dolci o da stendere, orzo da caffè e zuppe in busta non sono «pasta secca»', () => {
  for (const [name, kcal] of [['Spaghetti', 130], ['Riso cotto', 130], ['Pasta sfoglia', 380], ['Pasta frolla', 390], ['Pasta di mandorle', 390], ['Orzo solubile', 371], ['Orzo tostato', 350], ['Riso soffiato', 380],
    ['Zuppa di miglio lenticchie rosse e finocchio', 314]]) assert.equal(grams(name, kcal), null, name);
  assert.equal(grams('Fette Malto d\'Orzo', 398), 30);                                                // fette tostate, non orzo in chicco
});

test('typicalPortion: panettone, pandoro e colomba una fetta di 80 g; pesce fresco 150 g, affumicato 50 g; semi come la frutta secca; cioccolato con nocciole 25 g', () => {
  for (const [name, kcal] of [['Panettone classico', 380], ['Colomba pasquale', 394], ['Pandoro', 400]]) assert.equal(grams(name, kcal), 80, name);
  for (const [name, kcal] of [['Filetti di merluzzo', 80], ['Salmone', 190], ['Trota salmonata', 140], ['Orata', 120]]) assert.equal(grams(name, kcal), 150, name);
  assert.equal(grams('Salmone affumicato', 180), 50);
  assert.equal(grams('Salmone al naturale in scatola', 150), null);                                  // le scatolette hanno la loro porzione
  assert.equal(grams('Semi di zucca', 560), 30);
  assert.equal(grams('Snack di mais', 480), 30);
  assert.equal(grams('Cioccolato al latte con nocciole', 560), 25);
});

test('typicalPortion: fette biscottate, biscotti, cracker, cereali e barrette 30 g; merendine 40 g; pane 50 g; piadina e focaccia 80 g', () => {
  for (const [name, kcal] of [['Fette biscottate integrali', 387], ['Biscotti Pan di Stelle', 440], ['Frollini', 470], ['Crackers salati', 430], ['Grissini', 420], ['Corn flakes', 370], ['Muesli croccante', 400],
    ['Barretta ai cereali', 390], ['Wafer', 510]]) assert.equal(grams(name, kcal), 30, name);
  for (const [name, kcal] of [['Plumcake allo yogurt', 380], ['Brioche', 400], ['Croissant', 410], ['Merendina al cacao', 390]]) assert.equal(grams(name, kcal), 40, name);
  for (const [name, kcal] of [['Pane integrale', 250], ['Pancarré', 270], ['Panino al latte', 290]]) assert.equal(grams(name, kcal), 50, name);
  for (const [name, kcal] of [['Piadina', 300], ['Focaccia', 270]]) assert.equal(grams(name, kcal), 80, name);
  for (const [name, kcal] of [['Pane grattugiato', 360], ['Biscotti', 300]]) assert.equal(grams(name, kcal), null, name);        // il pangrattato è un condimento; sotto 350 kcal non sono biscotti secchi
});

test('typicalPortion: yogurt 125 g, latte e bevande vegetali 200 g, mozzarella 125 g, formaggi 50 g, spalmabili 30 g', () => {
  assert.deepEqual(typicalPortion('Yogurt greco bianco', 59), { grams: 125, label: '1 vasetto' });
  assert.deepEqual(typicalPortion('Latte parzialmente scremato', 46), { grams: 200, label: '1 bicchiere' });
  assert.equal(grams('Bevanda di soia', 39), 200);
  assert.equal(grams('Bevanda all\'avena', 45), 200);
  assert.equal(grams('Mozzarella di bufala', 288), 125);
  assert.equal(grams('Burrata', 330), 125);
  for (const [name, kcal] of [['Parmigiano Reggiano', 392], ['Formaggio a fette', 300], ['Pecorino romano', 387], ['Provolone dolce', 350], ['Gorgonzola', 330]]) assert.equal(grams(name, kcal), 50, name);
  for (const [name, kcal] of [['Formaggio spalmabile', 220], ['Philadelphia', 170]]) assert.equal(grams(name, kcal), 30, name);
  for (const [name, kcal] of [['Latte in polvere', 480], ['Latte condensato', 330], ['Pizza mozzarella e pomodoro', 250]]) assert.equal(grams(name, kcal), null, name);
});

test('typicalPortion: salumi 50 g, tonno 80 g, frutta secca 30 g, legumi (secchi 50 g, cotti 150 g), cioccolato 25 g, snack salati 30 g', () => {
  for (const [name, kcal] of [['Prosciutto cotto', 120], ['Prosciutto crudo', 250], ['Salame Milano', 400], ['Mortadella', 300], ['Bresaola', 150], ['Speck', 300]]) assert.equal(grams(name, kcal), 50, name);
  for (const [name, kcal] of [['Tonno all\'olio di oliva', 200], ['Tonno al naturale', 110], ['Sgombro', 180]]) assert.equal(grams(name, kcal), 80, name);
  for (const [name, kcal] of [['Noci', 650], ['Mandorle', 600], ['Arachidi tostate', 590], ['Pistacchi', 570]]) assert.equal(grams(name, kcal), 30, name);
  assert.equal(grams('Lenticchie secche', 330), 50);
  assert.equal(grams('Fagioli borlotti', 90), 150);
  assert.equal(grams('Ceci in scatola', 110), 150);
  for (const [name, kcal] of [['Cioccolato fondente 70%', 575], ['Tavoletta di cioccolato al latte', 540]]) assert.equal(grams(name, kcal), 25, name);
  for (const [name, kcal] of [['Patatine classiche', 540], ['Pringles', 520], ['Popcorn', 480]]) assert.equal(grams(name, kcal), 30, name);
  for (const [name, kcal] of [['Patatine fritte surgelate', 150], ['Crema di cioccolato', 540], ['Cioccolata calda', 80]]) assert.notEqual(grams(name, kcal), 25, name);
});

test('typicalPortion: condimenti 10-30 g, zuppe 250 g, bevande 200-330 g, uova 60 g', () => {
  assert.equal(grams('Olio extra vergine di oliva', 900), 10);
  assert.equal(grams('Burro', 740), 10);
  assert.equal(grams('Miele millefiori', 304), 20);
  assert.equal(grams('Marmellata di albicocche', 250), 20);
  assert.equal(grams('Crema spalmabile alle nocciole', 540), 15);
  assert.equal(grams('Maionese', 700), 15);
  assert.equal(grams('Ketchup', 110), 15);
  assert.equal(grams('Pesto alla genovese', 450), 30);
  assert.equal(grams('Minestrone', 40), 250);
  assert.equal(grams('Vellutata di zucca', 50), 250);
  assert.equal(grams('Succo di arancia', 45), 200);
  assert.equal(grams('Aranciata', 40), 200);
  assert.equal(grams('Birra chiara', 43), 330);
  assert.deepEqual(typicalPortion('Uova fresche', 143), { grams: 60, label: '1 uovo' });
});

test('typicalPortion: niente famiglia o fuori dalle soglie di kcal = nessuna porzione tipica (resta 100 g)', () => {
  for (const [name, kcal] of [['Granarolo', 47], ['Nutella', 539], ['Qualcosa di buono', 100], ['', 100], ['Eldorada', 479], ['Mulino Bianco', 400]]) assert.equal(typicalPortion(name, kcal), null, name);
});

test('portionFor: la porzione dichiarata se è credibile, altrimenti la tipica, altrimenti niente', () => {
  assert.deepEqual(portionFor({ name: 'De Cecco Spaghetti Nr. 12', kcal: 351, serving: 200 }), { grams: 80, label: 'Porzione tipica' });   // 200 g di pasta secca non sono una porzione
  assert.deepEqual(portionFor({ name: 'Penne Rigate N°73', kcal: 359, serving: 175 }), { grams: 80, label: 'Porzione tipica' });
  assert.deepEqual(portionFor({ name: 'Spaghetti', kcal: 356, serving: 100 }), { grams: 100, label: '1 porzione' });                       // fino al doppio resta com'è
  assert.deepEqual(portionFor({ name: 'Pesto Rosso', kcal: 329, serving: 200 }), { grams: 30, label: 'Porzione tipica' });                // il vasetto non è una porzione
  assert.deepEqual(portionFor({ name: 'Eldorada', kcal: 479, serving: 130 }), { grams: 130, label: '1 porzione' });                       // nessuna famiglia: ci si fida della confezione
  assert.deepEqual(portionFor({ name: 'Mozzarella', kcal: 250, serving: 0 }), { grams: 125, label: 'Porzione tipica' });
  assert.equal(portionFor({ name: 'Qualcosa', kcal: 100, serving: 0 }), null);
});

// ---- il file vero ----

const rows = readFileSync(new URL('../src/data/foods-it.tsv', import.meta.url), 'utf8').split('\n').slice(1).filter(Boolean).map(line => {
  const [, name, , kcal, , , , serving] = line.split('\t');
  return { name, kcal: Number(kcal), serving: Number(serving) };
});

test('file vero: una buona parte dei prodotti senza porzione dichiarata riceve una porzione tipica, e nessuna porzione tipica è assurda', () => {
  const without = rows.filter(row => row.serving === 0);
  const covered = without.filter(row => typicalPortion(row.name, row.kcal));
  assert.ok(covered.length / without.length >= 0.4, `solo il ${Math.round(100 * covered.length / without.length)}% dei prodotti senza porzione ne riceve una tipica`);   // 41,7% misurato il 27/11
  for (const row of covered) {
    const { grams: g } = typicalPortion(row.name, row.kcal);
    assert.ok(g >= 5 && g <= 330, `${row.name}: ${g} g`);
    assert.ok((g * row.kcal) / 100 <= 800, `${row.name}: ${g} g = ${Math.round((g * row.kcal) / 100)} kcal (non è una porzione)`);
  }
});

test('file vero: «De Cecco Spaghetti» e le porzioni da 200 g di pasta secca non propongono più 200 g', () => {
  const dececco = rows.find(row => row.name === 'De Cecco Spaghetti Nr. 12');
  assert.ok(dececco, 'manca la riga di prova');
  assert.equal(portionFor({ name: dececco.name, kcal: dececco.kcal, serving: dececco.serving }).grams, 80);
});

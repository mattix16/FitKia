// Diario giorno per giorno (diaryDays.js): quali giorni si mostrano, in che ordine e con che cosa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diaryDays } from '../src/diaryDays.js';
import { emptyDay, addEntry, makeEntry } from '../src/log.js';

const TODAY = '2026-12-08';
const pasta = { id: 'pasta', name: 'Pasta al pomodoro', per100g: { kcal: 150, protein: 5, carbs: 28, fat: 2 } };
const pollo = { id: 'pollo', name: 'Pollo (Petto crudo)', per100g: { kcal: 110, protein: 23, carbs: 0, fat: 1.5 } };
const day = (...items) => items.reduce((d, [meal, food, grams]) => addEntry(d, meal, makeEntry(food, grams)), emptyDay());

test('oggi sempre per primo, anche vuoto; poi solo i giorni passati con alimenti o note, dal più recente', () => {
  const logs = { '2026-12-05': day(['lunch', pasta, 200]), '2026-12-07': emptyDay(), '2026-12-01': day(['dinner', pollo, 100]), '2026-12-09': day(['lunch', pasta, 100]) };
  const journal = { '2026-12-06': { note: 'Pizza con amici', mood: 2 } };
  const { days, more } = diaryDays({ logs, journal }, { today: TODAY, limit: 10 });
  assert.deepEqual(days.map(d => d.date), [TODAY, '2026-12-06', '2026-12-05', '2026-12-01']);   // il 7 è vuoto, il 9 è nel futuro
  assert.equal(more, false);
  assert.deepEqual(days[0], { date: TODAY, kcal: 0, meals: [], mood: null, note: '' });
  assert.deepEqual(days[1], { date: '2026-12-06', kcal: 0, meals: [], mood: 2, note: 'Pizza con amici' });
});

test('ogni giorno: kcal totali e pasti nell\'ordine di MEALS, con i nomi degli alimenti e le kcal del pasto', () => {
  const logs = { [TODAY]: day(['dinner', pollo, 100], ['lunch', pasta, 200], ['lunch', pasta, 100]) };
  const [today] = diaryDays({ logs, journal: {} }, { today: TODAY, limit: 5 }).days;
  assert.equal(today.kcal, 560);
  assert.deepEqual(today.meals, [
    { id: 'lunch', label: 'Pranzo', names: ['Pasta al pomodoro', 'Pasta al pomodoro'], kcal: 450 },
    { id: 'dinner', label: 'Cena', names: ['Pollo (Petto crudo)'], kcal: 110 },
  ]);
});

test('limite: si mostrano i primi `limit` giorni e `more` dice se ce ne sono altri', () => {
  const logs = Object.fromEntries(['2026-12-01', '2026-12-02', '2026-12-03'].map(date => [date, day(['lunch', pasta, 100])]));
  const first = diaryDays({ logs, journal: {} }, { today: TODAY, limit: 2 });
  assert.deepEqual(first.days.map(d => d.date), [TODAY, '2026-12-03']);
  assert.equal(first.more, true);
  assert.equal(diaryDays({ logs, journal: {} }, { today: TODAY, limit: 4 }).more, false);
});


test('scheda del giorno: titolo Oggi/Ieri/giorno, nomi e nota dell\'utente sempre escapati, barra rossa oltre l\'obiettivo', async () => {
  const { dayCardMarkup, dayTitle } = await import('../src/ui/diary.js');
  assert.match(dayTitle(TODAY, TODAY), /^Oggi · /);
  assert.match(dayTitle('2026-12-07', TODAY), /^Ieri · /);
  assert.match(dayTitle('2026-12-06', TODAY), /^Domenica 6 dic/);
  const day = { date: '2026-12-06', kcal: 2304, meals: [{ id: 'lunch', label: 'Pranzo', names: ['<b>Lasagne</b>'], kcal: 1120 }], mood: 2, note: 'Pizza & "amici"\nsera' };
  const html = dayCardMarkup(day, 1780, TODAY);
  assert.match(html, /&lt;b&gt;Lasagne&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>Lasagne/);
  assert.match(html, /Pizza &amp; &quot;amici&quot;<\/span>/);            // solo la prima riga della nota
  assert.match(html, /data-open-day="2026-12-06"/);
  assert.match(html, /bg-danger/);
  assert.match(html, /--tone: var\(--carbs\)/);                         // il volto dell'umore «Così così»
  assert.doesNotMatch(dayCardMarkup({ ...day, kcal: 1500, mood: null }, 1780, TODAY), /bg-danger|tone-icon/);
  assert.match(dayCardMarkup({ date: TODAY, kcal: 0, meals: [], mood: null, note: '' }, 1780, TODAY), /Ancora niente oggi/);
});

test('Ricette e pasti: tre gruppi (ricette, pasti salvati, alimenti tuoi), nomi escapati, gruppo vuoto con una spiegazione', async () => {
  const { recipesMarkup } = await import('../src/ui/diary.js');
  const recipe = { id: 'r1', name: 'Pesto <della> nonna', custom: true, per100g: { kcal: 200, protein: 5, carbs: 30, fat: 7 }, portions: [{ label: '1 porzione', grams: 250 }],
    recipe: { cookedWeightG: 1000, servings: 4, ingredients: [{}, {}, {}] } };
  const own = { id: 'c1', name: 'Torta della nonna', custom: true, per100g: { kcal: 380, protein: 6, carbs: 50, fat: 17 } };
  const favorite = { id: 'f1', name: 'Colazione solita', mealId: 'breakfast', items: [{ kcal: 200, protein: 1, carbs: 1, fat: 1 }, { kcal: 140, protein: 1, carbs: 1, fat: 1 }] };
  const html = recipesMarkup({ customFoods: [recipe, own], favorites: [favorite] });
  assert.match(html, /Ricette · 1/);
  assert.match(html, /Pesto &lt;della&gt; nonna/);
  assert.match(html, /3 ingredienti · 500 kcal a porzione/);
  assert.match(html, /2 alimenti · 340 kcal/);
  assert.match(html, /380 kcal per 100 g/);
  assert.match(html, /data-diary-edit="recipe" data-id="r1"/);
  assert.match(html, /data-diary-add="favorite" data-id="f1"/);
  assert.match(html, /data-diary-edit="custom" data-id="c1"/);
  const empty = recipesMarkup({ customFoods: [], favorites: [] });
  assert.equal((empty.match(/data-diary-add/g) ?? []).length, 0);
  assert.match(empty, /«Nuova ricetta»/);
});

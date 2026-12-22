// Fascia dell'obiettivo: le soglie 85% e 105% in un posto solo, e gli stessi stati in Home, statistiche e diario.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { bandState, targetRange, weekStates } from '../src/targetBand.js';
import { summarizeDays } from '../src/nutrition.js';
import { kcalChart, periodBounds, periodSummary } from '../src/stats.js';
import { emptyDay } from '../src/log.js';
import { ringView, weekDotsMarkup, macroBarsMarkup } from '../src/ui/dashboard.js';

const text = markup => markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

test('bandState: gli estremi 85% e 105% sono dentro, un filo fuori no', () => {
  assert.deepEqual([1699, 1700, 2000, 2100, 2101].map(kcal => bandState(kcal, 2000)), ['under', 'in', 'in', 'in', 'over']);
  assert.deepEqual([849, 850, 1050, 1051].map(kcal => bandState(kcal, 1000)), ['under', 'in', 'in', 'over']);   // 84,9% · 85% · 105% · 105,1%
  for (let goal = 500; goal <= 6000; goal += 7) {          // nessun errore di virgola mobile sugli estremi interi
    const { low, high } = targetRange(goal);
    assert.equal(bandState(Math.ceil(low - 1e-6), goal), 'in');
    assert.equal(bandState(Math.floor(high + 1e-6), goal), 'in');
    assert.equal(bandState(Math.floor(high + 1e-6) + 1, goal), 'over');
  }
});

test('bandState: senza dati o senza un obiettivo sensato è «empty», mai rosso', () => {
  for (const [kcal, goal] of [[0, 2000], [-5, 2000], [NaN, 2000], [undefined, 2000], [500, 0], [500, NaN], [500, undefined], [500, Infinity]]) assert.equal(bandState(kcal, goal), 'empty');
});

test('le soglie non sono riscritte altrove: TARGET_BAND si usa solo in config.js e targetBand.js', () => {
  const files = readdirSync(new URL('../src', import.meta.url), { recursive: true }).filter(name => name.endsWith('.js'));
  const users = files.filter(name => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8').includes('TARGET_BAND')).map(name => name.replaceAll('\\', '/')).sort();
  assert.deepEqual(users, ['config.js', 'targetBand.js']);
});

test('Home, «Ultimi 7 giorni», statistiche e grafico contano gli stessi giorni in target', () => {
  const kcal = [1699, 1700, 2100, 2101, 0];
  const days = kcal.map((value, i) => ({ date: `2026-12-0${i + 1}`, kcal: value, protein: 0 }));
  assert.equal(summarizeDays(days, 2000, '2026-12-10').daysInTarget, 2);
  const logs = Object.fromEntries(days.map(day => [day.date, { ...emptyDay(), lunch: day.kcal ? [{ id: 'a', name: 'x', grams: 1, kcal: day.kcal, protein: 0, carbs: 0, fat: 0 }] : [] }]));
  const summary = periodSummary(logs, [], periodBounds('month', '2026-12-10'), 2000, '2026-12-10');
  assert.equal(summary.daysInTarget, 2);
  assert.deepEqual(kcalChart(summary.days, 2000).bars.slice(0, 5).map(bar => bar.tone), ['under', 'in', 'in', 'over', 'empty']);
});

test('weekStates: da lunedì a domenica, i giorni futuri non hanno giudizio', () => {
  const kcal = { '2026-12-07': 2000, '2026-12-08': 900, '2026-12-09': 2500, '2026-12-10': 100 };
  const week = weekStates('2026-12-10', '2026-12-10', date => kcal[date] ?? 0, 2000);
  assert.deepEqual(week.map(day => day.date), ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
  assert.deepEqual(week.map(day => day.state), ['in', 'under', 'over', 'under', 'future', 'future', 'future']);
  assert.deepEqual(week.map(day => day.isToday), [false, false, false, true, false, false, false]);
  assert.equal(weekStates('2026-12-06', '2026-12-10', () => 0, 2000)[0].date, '2026-11-30');   // domenica = ultimo giorno della settimana, a cavallo del mese
});

test('ringView: tre stati più il vuoto, ognuno detto anche a parole', () => {
  const at = kcal => ringView(kcal, 2000);
  assert.deepEqual([at(0).state, at(1000).state, at(1800).state, at(2050).state, at(2200).state], ['empty', 'under', 'in', 'in', 'over']);
  assert.equal(at(1800).status, 'In target');
  assert.equal(at(1800).label, 'kcal rimanenti');
  assert.equal(at(2050).label, 'kcal oltre');                  // sopra l'obiettivo ma nella fascia: non è un eccesso
  assert.equal(at(2050).status, 'In target');
  assert.equal(at(2200).label, 'kcal in eccesso');
  assert.equal(at(2200).status, 'Sopra il target');
  assert.equal(at(1000).status, '');
  assert.equal(at(0).status, '');
  assert.equal(at(1800).aria, '1.800 kcal su 2.000. In target, 200 kcal rimanenti.');
  assert.equal(at(2200).aria, '2.200 kcal su 2.000. Sopra il target, 200 kcal in eccesso.');
  assert.equal(at(0).aria, 'Niente registrato. Obiettivo 2.000 kcal.');
});

test('weekDotsMarkup: forma e testo cambiano, non solo il colore; i futuri sono tratteggiati', () => {
  const kcal = { '2026-12-07': 2000, '2026-12-08': 900, '2026-12-09': 2500 };
  const items = weekDotsMarkup(weekStates('2026-12-10', '2026-12-10', date => kcal[date] ?? 0, 2000)).split('<li').slice(1);
  assert.equal(items.length, 7);
  assert.match(text('<li' + items[0]), /lunedì 7 dic: in target/);
  assert.match(text('<li' + items[1]), /martedì 8 dic: sotto il target/);
  assert.match(text('<li' + items[2]), /mercoledì 9 dic: sopra il target/);
  assert.match(text('<li' + items[3]), /oggi: niente registrato/);
  assert.match(text('<li' + items[4]), /venerdì 11 dic: deve ancora venire/);
  assert.ok(items[4].includes('border-dashed') && !items[3].includes('border-dashed'));
  assert.equal(new Set(items.slice(0, 5).map(item => item.match(/<span aria-hidden="true" class="week-dot[\s\S]*?<\/span>/)[0])).size, 5);
});

test('i macro diventano rossi solo oltre il 105%: superarli di poco è normale', () => {
  const targets = { protein: 100, carbs: 200, fat: 60 };
  const red = totals => macroBarsMarkup(totals, targets).split('<div class="flex-1').slice(1).map(bar => bar.includes('bg-danger'));
  assert.deepEqual(red({ protein: 105, carbs: 201, fat: 64 }), [false, false, true]);
});

// Numeri scritti da una persona (2.0): virgola o punto, migliaia all'italiana, mai un numero sbagliato di nascosto. I campi sono di testo: un <input type="number"> in un browser
// non italiano buttava via la virgola («72,5» diventava 725) e leggeva «1.200» come 1,2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { formatInput, parseKcal, parseNumber, keepUnits } from '../src/numbers.js';
import { readCookedWeight, validateCustomFood, validateFavorite, validateProfile, validateQuickAdd, validateWeightInput } from '../src/validation.js';

const path = relative => fileURLToPath(new URL(relative, import.meta.url));

test('parseNumber: virgola e punto sono lo stesso decimale', () => {
  for (const [raw, value] of [['72,5', 72.5], ['72.5', 72.5], [' 72,5 ', 72.5], ['0,8', 0.8], ['0.125', 0.125], ['0,125', 0.125], ['.5', 0.5], [',5', 0.5], ['72,', 72], ['72.', 72], ['1,850', 1.85], ['180', 180], ['007', 7]]) {
    assert.equal(parseNumber(raw), value, `«${raw}»`);
  }
});

test('parseNumber: un punto seguito da tre cifre è quello delle migliaia, come si scrive in italiano', () => {
  for (const [raw, value] of [['1.850', 1850], ['12.400', 12400], ['12.400,5', 12400.5], ['1 850', 1850], ['1\u00a0850,5', 1850.5], ['1\'850', 1850], ['1,850.4', 1850.4], ['1.234.567', 1234567]]) {
    assert.equal(parseNumber(raw), value, `«${raw}»`);
  }
});

test('parseNumber: se il campo non arriva a mille, tre cifre dopo il punto sono decimali («72.500» kg)', () => {
  assert.equal(parseNumber('72.500', 300), 72.5);
  assert.equal(parseNumber('3.125', 100), 3.125);
  assert.equal(parseNumber('1.500', 2000), 1500);
});

test('parseNumber: vuoto e testo sono NaN, mai zero; il segno meno si legge (e poi è fuori dai limiti)', () => {
  for (const raw of ['', '   ', null, undefined, 'abc', '1e3', '0x10', 'Infinity', 'NaN', '1,2,3', '12.34.567', '1.2.3', '--5', '5 kg']) assert.ok(Number.isNaN(parseNumber(raw)), `«${raw}»`);
  assert.equal(parseNumber('0'), 0);
  assert.equal(parseNumber('-5'), -5);
  assert.equal(parseNumber('-0,5'), -0.5);
});

test('parseNumber e parseKcal: un numero vero passa com\'è (un backup non si rilegge come testo)', () => {
  assert.equal(parseNumber(1.234), 1.234);
  assert.equal(parseNumber(1234.567), 1234.567);
  assert.ok(Number.isNaN(parseNumber(NaN)));
  assert.equal(parseKcal(1.234), 1);
  assert.equal(parseKcal(1850.4), 1850);
});

test('parseKcal: migliaia col punto, con lo spazio o senza, decimali con virgola o punto; vuoto e testo sono NaN', () => {
  for (const [raw, kcal] of [['1850', 1850], ['1.850', 1850], ['1 850', 1850], ['1.850 kcal', 1850], ['1.850,4', 1850], ['1850.5', 1851], [' 1700 ', 1700], ['1,850', 1850], ['850', 850], [1700, 1700]]) {
    assert.equal(parseKcal(raw), kcal, `«${raw}»`);
  }
  for (const raw of ['', '   ', 'abc', '-1700', '1.8.5', 'NaN', 'Infinity', '1e3', null, undefined, '12.34.567,1x']) assert.ok(Number.isNaN(parseKcal(raw)), `«${raw}»`);
});

test('formatInput: nei campi la virgola, senza il punto delle migliaia; sconosciuto = vuoto; e si rilegge uguale', () => {
  assert.deepEqual([72.5, 1850, 0, 0.45, 12.125, undefined, null, NaN].map(formatInput), ['72,5', '1850', '0', '0,45', '12,125', '', '', '']);
  for (const value of [0, 0.45, 72.5, 1234.5, 12.125, 10000]) assert.equal(parseNumber(formatInput(value)), value);
});

test('«1.200» kcal sono milleduecento, non una: «Solo calorie», peso cotto e grammi di un pasto salvato', () => {
  assert.equal(validateQuickAdd({ kcal: '1.200' }).value.kcal, 1200);
  assert.equal(validateQuickAdd({ kcal: '1.200,6' }).value.kcal, 1201);
  assert.equal(validateQuickAdd({ kcal: '300', protein: '12.5' }).value.protein, 12.5);
  assert.deepEqual(readCookedWeight('1.200'), { value: 1200 });
  const item = { foodId: 'x', name: 'Brodo', grams: 100, kcal: 10, protein: 1, carbs: 1, fat: 0 };
  assert.equal(validateFavorite({ name: 'Cena', items: [{ item, grams: '1.500' }] }).value.items[0].grams, 1500);
});

test('pesi e altezza: virgola, punto e tre decimali danno lo stesso numero', () => {
  for (const raw of ['72,5', '72.5', '72.500', '72,50']) assert.equal(validateWeightInput({ weightKg: raw }).value?.weightKg, 72.5, raw);
  const profile = { name: 'Ada', age: '30', weightKg: '72,5', heightCm: '175', sex: 'female', goal: 'lose', activity: 'light', targetWeightKg: '68.5' };
  assert.deepEqual([validateProfile(profile).value.weightKg, validateProfile(profile).value.targetWeightKg], [72.5, 68.5]);
  assert.ok(validateWeightInput({ weightKg: '' }).errors.weightKg);
});

test('alimento tuo: un valore dimenticato è un errore, non uno zero salvato di nascosto', () => {
  const full = { name: 'Barretta', kcal: '380', protein: '20', carbs: '40', fat: '12' };
  assert.equal(validateCustomFood(full).ok, true);
  for (const key of ['kcal', 'protein', 'carbs', 'fat']) {
    for (const empty of ['', '  ', undefined]) {
      const { ok, errors } = validateCustomFood({ ...full, [key]: empty });
      assert.equal(ok, false, key);
      assert.match(errors[key], /etichetta/, key);
    }
  }
  const zero = validateCustomFood({ name: 'Acqua', kcal: '0', protein: '0', carbs: '0', fat: '0' });
  assert.deepEqual(zero.value.per100g, { kcal: 0, protein: 0, carbs: 0, fat: 0 });
  assert.equal(validateCustomFood({ ...full, kcal: '1.850' }).ok, false);          // milleottocento kcal per 100 g: fuori scala, non «2»
});

test('nessun campo numerico è di tipo number: sono campi di testo con la tastiera dei numeri', () => {
  const html = readFileSync(path('../index.html'), 'utf8');
  const sources = [['index.html', html], ...readdirSync(path('../src/ui')).filter(name => name.endsWith('.js')).map(name => [name, readFileSync(path(`../src/ui/${name}`), 'utf8')])];
  for (const [name, text] of sources) assert.doesNotMatch(text, /type="number"|type='number'|type=number/, name);
  for (const field of ['age', 'weightKg', 'heightCm', 'targetWeightKg', 'kcal', 'protein', 'carbs', 'fat', 'cookedWeightG', 'servings', 'fiberG', 'satFatG', 'saltG', 'sugarsG', 'portionGrams']) {
    const tags = html.match(new RegExp(`<input[^>]*\\bname="${field}"[^>]*>`, 'g')) ?? [];
    assert.ok(tags.length > 0, field);
    for (const tag of tags) {
      assert.match(tag, /inputmode="(numeric|decimal)"/, tag);
      assert.match(tag, /type="text"/, tag);
      assert.doesNotMatch(tag, /\b(step|min|max)=/, tag);                          // su un campo di testo non vogliono dire nulla
    }
  }
});

test('le kcal a schermo hanno sempre il punto delle migliaia: «1.850 kcal», anche nella barra del pasto e nei pasti salvati', () => {
  const already = /formatInt\(|signedKcal\(|signed\(diff\)|MACRO_KCAL\[key\]|^formula$|^value$/;          // già scritti con formatInt dove nascono (o 4 e 9 kcal per grammo)
  for (const name of readdirSync(path('../src/ui')).filter(file => file.endsWith('.js'))) {
    const text = readFileSync(path(`../src/ui/${name}`), 'utf8');
    const bare = [...text.matchAll(/\$\{([^{}]*)\} kcal\b/g)].map(match => match[1]).filter(expression => !already.test(expression));
    assert.deepEqual(bare, [], name);
  }
});

test('i numeri si scrivono da un posto solo: nessun altro modulo crea un formattatore suo (e perde il punto delle migliaia)', () => {
  const root = new URL('../src/', import.meta.url);
  const files = readdirSync(root, { recursive: true }).map(String).filter(name => name.endsWith('.js') && name !== 'numbers.js');
  assert.deepEqual(files.filter(name => /Intl\.NumberFormat|toLocaleString\('it/.test(readFileSync(new URL(name, root), 'utf8'))), []);
});

// ---------- «420 kcal» non si divide andando a capo ----------

test('un numero e la sua unità restano sulla stessa riga: lo spazio tra i due non si spezza', () => {
  const nb = '\u00a0';
  assert.equal(keepUnits('Domani: 1 alimento pianificato · 420 kcal'), `Domani: 1 alimento pianificato · 420${nb}kcal`);
  assert.equal(keepUnits('Yogurt (Greco 0%) (170 g), Latte (200 ml)'), `Yogurt (Greco 0%) (170${nb}g), Latte (200${nb}ml)`);
  assert.equal(keepUnits('circa −0,5 kg a settimana, 2,25 L, 76,5 cm'), `circa −0,5${nb}kg a settimana, 2,25${nb}L, 76,5${nb}cm`);
  assert.equal(keepUnits('1.750 + 180 = 1.930 kcal.'), `1.750 + 180 = 1.930${nb}kcal.`);
});

test('keepUnits tocca solo lo spazio prima di un\'unità: le altre parole vanno a capo come prima', () => {
  for (const text of ['3 alimenti', '7 giorni', '2 gennaio', '100 grammi', '5 litri', '4 Latte', '0 g/kg di prova'.replace('0 g/kg', 'nessun g/kg'), 'kcal rimanenti', '']) assert.equal(keepUnits(text), text, text);
  assert.equal(keepUnits('7 giorni · 64,9 kg'), '7 giorni · 64,9\u00a0kg');
});

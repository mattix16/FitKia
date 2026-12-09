// Il controllo a tappeto del dataset (scripts/lib/audit.mjs, scripts/audit-dataset.mjs) e le correzioni della pulizia che ne vengono (2026-12-09):
// doppioni con il nome scritto in un altro modo, resti di confezione e marca ripetuta in coda al nome, correzioni approvate a mano (scripts/data/dictionary-overrides.tsv).
// Gli esempi sono nomi, marche e valori veri di src/data/foods-it.tsv prima della pulizia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEADER, applyOverrides, parseDictionary, parseOverrides, stripNameTail, tidyRows } from '../scripts/lib/dictionary.mjs';
import { CHECKS, auditCurated, auditDictionary, auditDrinks, dirtyNameReason, familyOf, formatFindings, hasValidCheckDigit, isInStoreCode, looksLikeDrink, looksTruncated,
  looseDuplicates, summarize, zeroIsNormal } from '../scripts/lib/audit.mjs';
import { formatMarkdown } from '../scripts/audit-dataset.mjs';
import { portionFor, typicalPortion } from '../src/data/portions.js';
import { FOODS, flatFoods } from '../src/data/foods.js';
import { extendedMismatches } from '../src/nutrition.js';

const row = (code, name, brand, kcal, extra = {}) => ({ code, name, brand, kcal, protein: 0, carbs: Math.round(kcal / 4), fat: 0, serving: 0, flags: '', ...extra });
const checks = findings => findings.map(item => `${item.check} ${item.code}`);

// ---------- Codici a barre ----------

test('hasValidCheckDigit: EAN-13, EAN-8, UPC-A e GTIN-14 veri tornano; una cifra sbagliata o un codice troncato no', () => {
  for (const code of ['8013355999143', '8000500310427', '80050865', '5449000000996', '036000291452', '08013355999143']) assert.ok(hasValidCheckDigit(code), code);
  for (const code of ['8013355999144', '10018608', '2000000053524', '123', '80135A5999143']) assert.equal(hasValidCheckDigit(code), false, code);
});

test('isInStoreCode: solo gli EAN-13 con prefisso 2 (peso variabile o codice del negozio); gli EAN-8 Lidl (20…) restano codici veri', () => {
  assert.ok(isInStoreCode('2146925001581'));
  assert.equal(isInStoreCode('20047238'), false);
  assert.equal(isInStoreCode('8013355999143'), false);
});

// ---------- Valori ----------

test('familyOf: la famiglia si riconosce dalla prima parola di un nome corto; piatti, condimenti e prodotti diversi con la stessa parola no', () => {
  assert.equal(familyOf('Sale')?.id, 'sale');
  assert.equal(familyOf('Olio extravergine di oliva')?.id, 'olio');
  assert.equal(familyOf('Tonno all\'olio di oliva')?.id, 'tonno');
  assert.equal(familyOf('Albicocche')?.id, 'frutta-fresca');
  assert.equal(familyOf('Albicocche secche'), null);
  assert.equal(familyOf('Crackers al sale'), null, 'la parola non è la prima');
  assert.equal(familyOf('Riso nocciola e cacao'), null, 'un nome lungo: è una bevanda, non il riso');
  assert.equal(familyOf('Burro di arachidi'), null);
  assert.equal(familyOf('Penne alla siciliana'), null);
});

test('zeroIsNormal: 0 kcal sono normali per acqua, tè, tisane, sale, aceto, dolcificanti e bibite zero; non per il cacao o una salvia secca', () => {
  for (const name of ['Acqua minerale naturale', 'Tisana rilassante', 'Sale iodato', 'Coca Cola zero zuccheri', 'Infuso ai frutti rossi', 'Melatonina e Magnesio']) assert.ok(zeroIsNormal(name), name);
  for (const name of ['Puro cacao 95%', 'Salvia', 'Capovero Grillo Cuvée', 'Chlorella vulgaris']) assert.equal(zeroIsNormal(name), false, name);
});

test('auditDictionary: valori impossibili per la famiglia, 0 kcal sospetti, gruppi lontani e porzioni enormi', () => {
  const rows = [row('8017596062932', 'Sale', 'Eurospin', 397, { protein: 99.2, carbs: 0 }), row('8017596000002', 'Sale fino', 'Coop', 0, { carbs: 0 }),
    row('8017331074725', 'Puro cacao 95%', "L'Angelica", 0, { carbs: 0 }), row('8003170070011', 'Acqua naturale', 'Conad', 0, { carbs: 0 }),
    row('8006380226001', 'Crema Novi', 'Novi', 550, { serving: 100 }), row('8001120000011', 'Olio coopF/F Biancolilla', 'Coop', 418, { protein: 15, carbs: 63, fat: 12 })];
  const found = checks(auditDictionary(rows));
  assert.ok(found.includes('valori-categoria 8017596062932'), 'un sale da 397 kcal');
  assert.ok(found.includes('valori-categoria 8001120000011'), 'un olio con 12 g di grassi');
  assert.ok(found.includes('valori-kcal-zero 8017331074725'));
  assert.ok(!found.some(item => item.endsWith('8003170070011') || item.endsWith('8017596000002')), 'acqua e sale a 0 kcal vanno bene');
  assert.ok(found.includes('porzione-sospetta 8006380226001'));
  assert.ok(!checks(auditDictionary(rows, { portionFor: () => ({ grams: 15 }) })).includes('porzione-sospetta 8006380226001'), "se l'app propone un'altra porzione, quella della confezione non conta");
  const group = [...Array.from({ length: 6 }, (_, i) => row(`70${i}`, 'Polenta', `Marca ${i}`, 340 + i)), row('8019730045283', 'Polenta', 'MD', 70)];
  assert.ok(checks(auditDictionary(group)).includes('valori-gruppo-lontani 8019730045283'));
});

// ---------- Doppioni ----------

test('looseDuplicates: stesso nome a meno di spazi e trattini, stessa marca, kcal vicine; non con kcal lontane, marche diverse o righe nascoste', () => {
  const rows = [row('1', 'Fiordifrutta albicocche', 'Rigoni di Asiago', 155), row('2', 'Fior di frutta albicocche', 'Rigoni di Asiago', 155),
    row('3', 'Pan grattato', '', 391), row('4', 'Pangrattato', '', 369), row('5', 'Zero più', 'Balocco', 436), row('6', 'Zeropiù', 'Balocco', 300),
    row('7', 'Corn-Flakes', 'Carrefour', 372), row('8', 'Cornflakes', 'Kellogg\'s', 378), row('9', 'Fior di frutta albicocche', 'Rigoni di Asiago', 155, { flags: 'd' })];
  assert.deepEqual([...looseDuplicates(rows)], [[1, 0], [3, 2]]);
});

test('auditDictionary: stessi valori con un nome contenuto nell\'altro, e stesso nome e marca con kcal molto diverse', () => {
  const rows = [row('8003950801026', 'Tonno', 'Iasa', 379, { protein: 16, fat: 35, carbs: 0 }), row('8003950801200', 'Tonno in scatola', 'Iasa', 379, { protein: 16, fat: 35, carbs: 0 }),
    row('8000965020787', "Tonno all'olio di oliva", 'Consilia', 179), row('8000965020800', "Tonno all'Olio di Oliva", 'Consilia', 433)];
  const found = checks(auditDictionary(rows));
  assert.ok(found.includes('doppione-stessi-valori 8003950801200'));
  assert.ok(found.includes('doppione-valori-diversi 8000965020800'));
});

// ---------- Nomi e marche ----------

test('looksTruncated e dirtyNameReason: nomi tagliati e resti di confezione; «Actimel +», «categoria A» e «Yogurt con pesca in pezzi» vanno bene', () => {
  assert.ok(looksTruncated('Knorr Zuppa Busta Verdura e'));
  assert.ok(looksTruncated('Frollini con gocce di'));
  for (const name of ['Actimel +', 'Uova fresche di categoria A', 'Mascarpone su', 'Miele di sulla']) assert.equal(looksTruncated(name), null, name);
  assert.match(dirtyNameReason('Birra Moretti Bottiglia ML'), /confezione/);
  assert.match(dirtyNameReason('Ciambelle al vino rosso - ciardi - ciardi', 'Ciardi'), /ripetuto/);
  assert.match(dirtyNameReason('Dolci sorsi... di Prugne'), /punteggiatura/);
  for (const name of ['Yogurt magro con pesca in pezzi', 'Cous cous (crudo)', 'Nero nero pistacchio', 'Muu Muu Cioccolato']) assert.equal(dirtyNameReason(name), null, name);
});

test('auditDictionary: marche quasi uguali (una lettera) solo se una è molto più usata dell\'altra', () => {
  const rows = [...Array.from({ length: 8 }, (_, i) => row(`80${i}`, `Prodotto ${i}`, 'Granarolo', 100)), row('8000000000901', 'Yogurt', 'Granarol', 100),
    row('8000000000902', 'Aceto', 'Rossini', 20), row('8000000000903', 'Aceto', 'Tossini', 20), row('8000000000904', 'Aceto rosso', 'Tossini', 20)];
  const similar = auditDictionary(rows).filter(item => item.check === 'marca-simile');
  assert.deepEqual(similar.map(item => [item.brand, item.into]), [['Granarol', 'Granarolo']]);
});

// ---------- Bevande ----------

test('looksLikeDrink e auditDrinks: kefir, nettari e latte di marca senza porzione da bere; non il «Fior di latte» o una provola', () => {
  for (const name of ['Kefir', 'Nettare albicocca', 'Bontal latte intero', 'Spremuta arancia rossa', 'Kombucha al tè verde']) assert.ok(looksLikeDrink(name, 50), name);
  for (const name of ['Fior di latte', 'Provola di latte', 'Caramelle al succo di arancia', 'Sciroppo alla menta']) assert.equal(looksLikeDrink(name, 300), false, name);
  const rows = [row('1', 'Kefir mousse al mirtillo', 'Milk', 101), row('2', 'Succo di arancia', 'Zuegg', 45), row('3', 'Bevanda di soia', 'Valsoia', 40), row('4', 'Kefir', 'Zymil', 67),
    row('5', 'Coca Cola zero zuccheri', 'Coca-Cola', 0), row('6', 'Nettare albicocca', 'Coop', 61)];
  assert.deepEqual(auditDrinks(rows, typicalPortion).map(item => item.code), ['1'], 'succo, bevande, kefir, bibite zero e nettari sono già in ml (portions.js)');
});

// ---------- Dizionario curato ----------

test('auditCurated: id e nomi doppi, sinonimi contesi, sinonimi uguali a un altro nome, valori che non tornano', () => {
  const foods = [
    { id: 'a', name: 'Sarde', per100g: { kcal: 135, protein: 19, carbs: 0, fat: 6.5 }, aliases: ['sardine'] },
    { id: 'b', name: 'Sardine', per100g: { kcal: 135, protein: 19, carbs: 0, fat: 6.5 } },
    { id: 'c', name: 'Vitello (fettina)', per100g: { kcal: 110, protein: 21, carbs: 0, fat: 3 }, aliases: ['scaloppina'] },
    { id: 'd', name: 'Scaloppine al limone', per100g: { kcal: 150, protein: 20, carbs: 4, fat: 6, sugarsG: 9 }, aliases: ['scaloppina'] },
    { id: 'e', name: 'Sarde', per100g: { kcal: 300, protein: 19, carbs: 0, fat: 6.5 } },
  ];
  const found = auditCurated(foods, foods, [], extendedMismatches);
  assert.deepEqual(found.map(item => `${item.check} ${item.code}`).sort(), ['curato-doppione e', 'curato-sinonimo-conteso d', 'curato-sinonimo-inutile a', 'curato-valori d', 'curato-valori e'].sort());
});

// ---------- Il dataset vero ----------

const realRows = parseDictionary(readFileSync(new URL('../src/data/foods-it.tsv', import.meta.url), 'utf8'));

test('foods-it.tsv: nessun rilievo «automatico» rimasto (la pulizia li ha già tolti) e il rapporto si scrive', () => {
  const findings = [...auditDictionary(realRows, { portionFor }), ...auditDrinks(realRows, typicalPortion), ...auditCurated(FOODS, flatFoods(FOODS), realRows, extendedMismatches)];
  assert.deepEqual(findings.filter(item => item.auto).map(item => item.code), []);
  assert.equal(summarize(findings).length, Object.keys(CHECKS).length);
  const tsv = formatFindings(findings).split('\n');
  assert.equal(tsv[0].split('\t').length, 12);
  assert.equal(tsv.length, findings.length + 2);
  assert.match(formatMarkdown(findings, { rows: realRows.length, curated: 1, date: '2026-12-09' }), /^# Controllo a tappeto/);
});

test('dizionario curato: nessun id o nome doppio e nessuna voce dai valori incoerenti', () => {
  const found = auditCurated(FOODS, flatFoods(FOODS), [], extendedMismatches).filter(item => ['curato-doppione', 'curato-valori', 'curato-porzione'].includes(item.check));
  assert.deepEqual(found.map(item => `${item.code}: ${item.detail}`), []);
});

// ---------- Le correzioni della pulizia ----------

test('stripNameTail: via la marca ripetuta dopo un trattino e la confezione rimasta sola in coda; «in brick», «al vetro» restano', () => {
  assert.equal(stripNameTail('Birra Moretti Bottiglia ML', 'Birra Moretti'), 'Birra Moretti');
  assert.equal(stripNameTail('Trofie GR', 'Maffei'), 'Trofie');
  assert.equal(stripNameTail('Burger gusto pollo - Valsoia - Valsoia', 'Valsoia'), 'Burger gusto pollo');
  assert.equal(stripNameTail('Break3 - loacker', 'Loacker'), 'Break3');
  assert.equal(stripNameTail('Tarallini multipack', ''), 'Tarallini');
  for (const name of ['Latte Intero in Brick', 'Tonno al vetro', 'Pasta - Conad', 'Lattina']) assert.equal(stripNameTail(name, 'Barilla'), name, name);
  assert.equal(stripNameTail('Pasta - Conad', 'Conad'), 'Pasta');
});

test('tidyRows: i doppioni si riconoscono anche con il nome scritto in un altro modo («Fior di frutta» e «Fiordifrutta»); ripassare non cambia nulla', () => {
  const rows = [row('1', 'Fiordifrutta albicocche', 'Rigoni di Asiago', 155), row('2', 'Fior di frutta albicocche', 'Rigoni di Asiago', 155), row('3', 'Pangrattato', '', 369),
    row('4', 'Pan grattato', '', 391), row('5', 'Birra Moretti Bottiglia ML', 'Birra Moretti', 37), row('6', 'Fior di frutta albicocche', 'Zuegg', 160)];
  const tidy = tidyRows(rows);
  assert.deepEqual(tidy.rows.map(r => `${r.code} ${r.name}`), ['1 Fiordifrutta albicocche', '3 Pangrattato', '5 Birra Moretti', '6 Fior di frutta albicocche']);
  assert.equal(tidy.removed.duplicates, 2);
  assert.equal(tidy.namesTrimmed, 1);
  const again = tidyRows(tidy.rows);
  assert.deepEqual([again.rows.length, again.removed.duplicates, again.namesTrimmed], [4, 0, 0]);
});

test('parseOverrides: righe con codice, azione, valore e nota; commenti e righe vuote si saltano; una riga sbagliata ferma tutto dicendo quale', () => {
  const text = 'codice\tazione\tvalore\tnota\n# commento\n\n8017596062932\ttogli\t\tsale da 397 kcal\n80359937\tnome\tYogurt intero\t\n8006380226001\tporzione\t15\t\n8000000000017\tnascondi\t\t\r\n';
  assert.deepEqual(parseOverrides(text), [{ code: '8017596062932', action: 'togli', value: '', note: 'sale da 397 kcal' }, { code: '80359937', action: 'nome', value: 'Yogurt intero', note: '' },
    { code: '8006380226001', action: 'porzione', value: '15', note: '' }, { code: '8000000000017', action: 'nascondi', value: '', note: '' }]);
  assert.throws(() => parseOverrides('123\ttogli\n'), /riga 1: codice non valido/);
  assert.throws(() => parseOverrides('codice\tazione\n80050865\tcancella\t\n'), /riga 2: azione «cancella»/);
  assert.throws(() => parseOverrides('80050865\tporzione\tmolta\n'), /valore «molta»/);
  const real = readFileSync(new URL('../scripts/data/dictionary-overrides.tsv', import.meta.url), 'utf8');
  assert.ok(Array.isArray(parseOverrides(real)), 'il file delle correzioni approvate si legge');
});

test('applyOverrides e tidyRows: togli, nome, marca, porzione e nascondi; un codice che non c\'è non fa nulla; il rapporto dice cosa è stato tolto', () => {
  const rows = [row('8017596062932', 'Sale', 'Eurospin', 397), row('80359937', 'Granarolo', 'Granarol', 140), row('8006380226001', 'Crema Novi', 'Novi', 550, { serving: 100 }),
    row('8000000000017', 'Biscotti', 'Coop', 450)];
  const overrides = parseOverrides('8017596062932\ttogli\t\tsale da 397 kcal\n80359937\tnome\tYogurt bianco\t\n80359937\tmarca\tGranarolo\t\n8006380226001\tporzione\t15\t\n8000000000017\tnascondi\t\t\n99999999\ttogli\t\t\n');
  const applied = applyOverrides(rows, overrides);
  assert.deepEqual(applied.rows.map(r => [r.code, r.name, r.brand, r.serving]), [['80359937', 'Yogurt bianco', 'Granarolo', 0], ['8006380226001', 'Crema Novi', 'Novi', 15], ['8000000000017', 'Biscotti', 'Coop', 0]]);
  assert.equal(rows[1].name, 'Granarolo', 'le righe originali non cambiano');
  const tidy = tidyRows(rows, { overrides });
  assert.equal(tidy.removed.overrides, 1);
  assert.match(tidy.discarded[0].reason, /correzioni approvate\): sale da 397 kcal/);
  assert.equal(tidy.rows.find(r => r.code === '8000000000017').flags, 'd');
  assert.deepEqual(tidyRows(tidy.rows, { overrides }).rows, tidy.rows, 'ripassare con le stesse correzioni non cambia nulla');
});

test('build:dictionary --overrides: il ripasso applica le correzioni di un file e le conta nel rapporto', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fitkia-overrides-'));
  try {
    writeFileSync(join(dir, 'foods-it.tsv'), `${HEADER}\n8013355501520\tPavesini\tPavesi\t389\t7\t83\t2.5\t25\t\n8017596062932\tSale\tEurospin\t397\t99.2\t0\t0\t0\t\n`);
    writeFileSync(join(dir, 'foods-it.meta.json'), JSON.stringify({ counts: { unique: 2, cut: 0, written: 2 } }));
    writeFileSync(join(dir, 'correzioni.tsv'), 'codice\tazione\tvalore\tnota\n8017596062932\ttogli\t\tsale da 397 kcal\n');
    const script = fileURLToPath(new URL('../scripts/build-dictionary.mjs', import.meta.url));
    const run = spawnSync(process.execPath, [script, join(dir, 'foods-it.tsv'), '--out', dir, '--overrides', join(dir, 'correzioni.tsv')], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(parseDictionary(readFileSync(join(dir, 'foods-it.tsv'), 'utf8')).map(r => r.code), ['8013355501520']);
    const meta = JSON.parse(readFileSync(join(dir, 'foods-it.meta.json'), 'utf8'));
    assert.equal(meta.tidy.overrides, 1);
    assert.equal(meta.counts.unique, meta.counts.written + meta.counts.cut + meta.counts.tidied);
    const missing = spawnSync(process.execPath, [script, join(dir, 'foods-it.tsv'), '--out', dir, '--overrides', join(dir, 'non-esiste.tsv')], { encoding: 'utf8' });
    assert.notEqual(missing.status, 0, 'un file di correzioni dato e mancante è un errore');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------- Le correzioni approvate il 2026-12-09 (dopo il controllo) ----------

test('foodIndex.byCode: un codice da negozio (EAN-13 con prefisso 2) non trova nulla; la riga si trova ancora per nome', async () => {
  const { createFoodIndex } = await import('../src/data/foodIndex.js');
  const index = createFoodIndex(`${HEADER}\n2221160003016\tPrimosale con pistacchio\tLidl\t311\t21\t1.3\t25\t0\t\n20047238\tNussmix\tAlesto\t648\t20.4\t6.4\t58\t0\t\n`);
  assert.equal(index.byCode('2221160003016'), null);
  assert.equal(index.byCode('20047238')?.name, 'Nussmix', 'gli EAN-8 Lidl restano codici veri');
  assert.equal(index.search('primosale', { limit: 5 }).items[0]?.name, 'Primosale con pistacchio');
});

test('portions: le bevande che prima andavano a grammi ora hanno il bicchiere (quindi ml): kefir, nettari, spremute, latte di marca, bibite zero, energy drink', () => {
  for (const [name, kcal] of [['Kefir', 67], ['Nettare albicocca', 61], ['Spremuta arancia rossa', 35], ['Bontal latte intero', 64], ['Coca Cola zero zuccheri', 0], ['Gatorade', 24],
    ['Bevanda alla melagrana', 62], ['Kombucha al tè verde', 13]]) assert.equal(typicalPortion(name, kcal)?.label, '1 bicchiere', name);
  for (const [name, kcal] of [['Kefir mousse al mirtillo', 101], ['Yogurt alla fragola', 95], ['Acqua e farina', 284]]) assert.notEqual(typicalPortion(name, kcal)?.label, '1 bicchiere', name);
});

test('foods-it.tsv con le correzioni approvate: via il «Sale» da 397 kcal e le porzioni da 100 g delle creme; la Coca-Cola e la Nutella si trovano ancora', async () => {
  const { createFoodIndex } = await import('../src/data/foodIndex.js');
  const index = createFoodIndex(readFileSync(new URL('../src/data/foods-it.tsv', import.meta.url), 'utf8'));
  assert.equal(index.byCode('8017596062932'), null, '«Sale» Eurospin da 397 kcal');
  assert.equal(realRows.find(r => r.code === '8006380226001')?.serving, 0, '«Crema Novi» non propone più 100 g');
  assert.ok(index.search('coca cola', { limit: 20 }).items.some(item => item.per100g.kcal === 42), 'la Coca-Cola vera resta nella ricerca');
  assert.ok(index.search('nutella', { limit: 20 }).items.some(item => item.name === 'Nutella'));
});

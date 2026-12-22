// scripts/lib/dictionary.mjs: le funzioni pure con cui si costruisce src/data/foods-it.tsv dall'esportazione di Open Food Facts.
// Valori e nomi di prova sono quelli di prodotti veri; ogni controllo deve accettare quello che è giusto e scartare quello che è sbagliato, dicendo perché.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HEADER, HEADER_V2, COLUMNS, COLUMNS_V2, NEEDED_COLUMNS, OPTIONAL_COLUMNS, formatOf, cleanProductName, cleanBrand, evaluateNutrition, buildCandidate, scoreCandidate, dedupeAndSort, formatRow, createDictionaryBuilder,
  NOT_A_BRAND, isForeignName, formLabel, tidyRows, parseDictionary, formatDictionary } from '../scripts/lib/dictionary.mjs';

/** Le colonne dell'esportazione per un prodotto buono (Pavesini); `over` cambia quello che serve. */
const fields = (over = {}) => ({ code: '8013355501520', product_name: 'Pavesini 200 gr', brands: 'Pavesi', categories_tags: 'en:biscuits', serving_quantity: '25',
  'energy-kcal_100g': '389', 'energy-kj_100g': '1628', 'energy_100g': '1628', proteins_100g: '7', carbohydrates_100g: '83', fat_100g: '2.5', alcohol_100g: '',
  unique_scans_n: '67', completeness: '0.7', states_tags: 'en:nutrition-facts-completed', data_quality_errors_tags: '', ...over });

test('cleanProductName: toglie spazi e peso in coda, e riporta il TUTTO MAIUSCOLO a maiuscole normali', () => {
  assert.equal(cleanProductName('  PAVESINI 200 GR '), 'Pavesini');
  assert.equal(cleanProductName('Latte intero 1 L'), 'Latte intero');
  assert.equal(cleanProductName('Fonzies  Gli Originali 100g'), 'Fonzies Gli Originali');
  assert.equal(cleanProductName('TUC ORIGINAL'), 'Tuc Original');
  assert.equal(cleanProductName('PASTA DI SEMOLA DI GRANO DURO'), 'Pasta di Semola di Grano Duro');
  assert.equal(cleanProductName('Twix'), 'Twix');
  assert.equal(cleanProductName("Nutella B-ready"), 'Nutella B-ready');
});

test('cleanProductName: scarta la spazzatura e accorcia i nomi troppo lunghi senza tagliare le parole', () => {
  for (const junk of ['www.esempio.it', 'http://x.it/prodotto', 'test', '12345', 'a', '', '   ', 'N/A', 'Caricamento…', 'Loading...', 'x'.repeat(90)]) assert.equal(cleanProductName(junk), '', JSON.stringify(junk));
  const long = cleanProductName('Biscotti frollini con gocce di cioccolato fondente e nocciole intere tostate');
  assert.ok(long.length <= 60 && !/[\s,;:-]$/.test(long) && 'Biscotti frollini con gocce di cioccolato fondente e nocciole intere tostate'.startsWith(long), long);
});

test('cleanBrand: la prima marca, ripulita e corta', () => {
  assert.equal(cleanBrand('Pavesi,Barilla'), 'Pavesi');
  assert.equal(cleanBrand('MULINO BIANCO'), 'Mulino Bianco');
  assert.equal(cleanBrand(' Kinder , Ferrero '), 'Kinder');
  for (const nothing of ['', 'xx', 'unknown', '123']) assert.equal(cleanBrand(nothing), '', nothing);
  assert.ok(cleanBrand('Cooperativa agricola dei produttori del nord Italia').length <= 24);
});

test('evaluateNutrition: accetta valori veri (Twix) e scarta quelli impossibili o incoerenti, dicendo perché', () => {
  assert.deepEqual(evaluateNutrition({ kcal: 493, kj: 2062, protein: 4.4, carbs: 65, fat: 24 }), { ok: true, flags: '' });
  assert.deepEqual(evaluateNutrition({ kcal: null, kj: 2062, protein: 4.4, carbs: 65, fat: 24 }), { ok: true, flags: '' });     // solo i kJ: si ricavano le kcal
  assert.equal(evaluateNutrition({ kcal: null, kj: null, protein: 1, carbs: 1, fat: 1 }).reason, 'valori nutrizionali mancanti');
  assert.equal(evaluateNutrition({ kcal: 300, protein: 120, carbs: 1, fat: 1 }).reason, 'valori impossibili');                   // proteine oltre 100 g
  assert.equal(evaluateNutrition({ kcal: 500, protein: 40, carbs: 40, fat: 40 }).reason, 'valori impossibili');                  // la somma supera 100 g
  assert.equal(evaluateNutrition({ kcal: 950, protein: 0, carbs: 0, fat: 100 }).reason, 'valori impossibili');                   // oltre 900 kcal
  assert.equal(evaluateNutrition({ kcal: -5, protein: 1, carbs: 1, fat: 1 }).reason, 'valori impossibili');
  assert.equal(evaluateNutrition({ kcal: 900, protein: 1, carbs: 1, fat: 1 }).reason, 'kcal non coerenti con i macro');
  assert.equal(evaluateNutrition({ kcal: 400, kj: 900, protein: 10, carbs: 60, fat: 15 }).reason, 'kJ e kcal non coincidono');
});

test('evaluateNutrition: l\'alcol spiega le kcal in più solo se dichiarato; tutto a zero solo se consentito (acque)', () => {
  assert.deepEqual(evaluateNutrition({ kcal: 85, kj: 356, protein: 0.1, carbs: 2.6, fat: 0, alcohol: 12 }), { ok: true, flags: 'a' });       // vino: l'alcol c'è
  assert.equal(evaluateNutrition({ kcal: 85, kj: 356, protein: 0.1, carbs: 2.6, fat: 0 }).reason, 'kcal non coerenti con i macro');          // stesse kcal senza alcol dichiarato
  assert.equal(evaluateNutrition({ kcal: 0, protein: 0, carbs: 0, fat: 0 }).reason, 'tutto a zero');
  assert.deepEqual(evaluateNutrition({ kcal: 0, protein: 0, carbs: 0, fat: 0, allowZero: true }), { ok: true, flags: '' });
});

test('buildCandidate: un prodotto buono diventa una voce pulita, con porzione, punteggio e chiave dei doppioni', () => {
  const { ok, candidate } = buildCandidate(fields());
  assert.equal(ok, true);
  assert.deepEqual({ ...candidate, score: undefined, key: undefined },
    { code: '8013355501520', name: 'Pavesini', brand: 'Pavesi', kcal: 389, protein: 7, carbs: 83, fat: 2.5, serving: 25, flags: '', score: undefined, key: undefined });
  assert.ok(candidate.score > 0);
  assert.equal(candidate.key, 'pavesini|pavesi|78');                                                                                  // nome|marca|kcal/5 arrotondato
});

test('buildCandidate: scarta e dice perché (codice, nome, valori, errori di qualità, nessuna prova di vita)', () => {
  const reason = over => buildCandidate(fields(over)).reason;
  assert.equal(reason({ code: '123' }), 'codice non valido');
  assert.equal(reason({ code: '80133555015X0' }), 'codice non valido');
  assert.equal(reason({ product_name: 'www.esempio.it' }), 'nome mancante o scadente');
  assert.equal(reason({ product_name: '' }), 'nome mancante o scadente');
  assert.equal(reason({ 'energy-kcal_100g': '', 'energy-kj_100g': '', energy_100g: '' }), 'valori nutrizionali mancanti');
  assert.equal(reason({ 'energy-kcal_100g': '900', 'energy-kj_100g': '' , energy_100g: '' }), 'kcal non coerenti con i macro');
  assert.equal(reason({ data_quality_errors_tags: 'en:energy-value-in-kcal-does-not-match-value-in-kj' }), 'errori di qualità segnalati');
  assert.equal(reason({ unique_scans_n: '0', completeness: '0.3' }), 'senza prove di vita');
});

test('buildCandidate: l\'acqua tutta a zero è una voce valida; la prova di vita può essere una scheda completa o una scansione', () => {
  const water = fields({ product_name: 'Acqua minerale naturale', brands: 'San Benedetto', categories_tags: 'en:beverages,en:waters', 'energy-kcal_100g': '0', 'energy-kj_100g': '0', energy_100g: '0',
    proteins_100g: '0', carbohydrates_100g: '0', fat_100g: '0' });
  assert.equal(buildCandidate(water).ok, true);
  assert.equal(buildCandidate({ ...water, categories_tags: 'en:snacks' }).reason, 'tutto a zero');
  assert.equal(buildCandidate(fields({ unique_scans_n: '0', completeness: '0.6' })).ok, true);                                       // scheda completa al 60%, mai scansionato
  assert.equal(buildCandidate(fields({ unique_scans_n: '1', completeness: '0.1' })).ok, true);                                       // una scansione, scheda povera
});

test('buildCandidate: la porzione è un numero intero di grammi plausibile, altrimenti 0', () => {
  const serving = value => buildCandidate(fields({ serving_quantity: value })).candidate.serving;
  assert.equal(serving('25'), 25);
  assert.equal(serving('12.5'), 13);
  for (const bad of ['', '0', 'abc', '5000', '1']) assert.equal(serving(bad), 0, bad);
});

test('buildCandidate: un peso da confezione non è una porzione (oltre 600 g, o oltre 800 kcal): il "+" non deve proporre 1 litro di latte o 500 g di pasta', () => {
  const light = value => buildCandidate(fields({ serving_quantity: value, 'energy-kcal_100g': '40', 'energy-kj_100g': '', energy_100g: '', proteins_100g: '3', carbohydrates_100g: '5', fat_100g: '1' })).candidate.serving;
  assert.equal(light('500'), 500);                                                                                   // una bottiglia da mezzo litro: 200 kcal
  assert.equal(light('600'), 600);
  assert.equal(light('601'), 0);
  assert.equal(light('1000'), 0);                                                                                    // il latte da 1 litro
  const dense = value => buildCandidate(fields({ serving_quantity: value })).candidate.serving;                      // 389 kcal ogni 100 g (Pavesini)
  assert.equal(dense('200'), 200);                                                                                   // 778 kcal
  assert.equal(dense('210'), 0);                                                                                     // 817 kcal: è un pacco
  assert.equal(dense('500'), 0);                                                                                     // 500 g di pasta o di biscotti
});

test('scoreCandidate: più scansioni, scheda più completa, marca e porzione = punteggio più alto', () => {
  const score = over => scoreCandidate(fields(over));
  assert.ok(score({ unique_scans_n: '200' }) > score({ unique_scans_n: '5' }));
  assert.ok(score({ completeness: '0.9' }) > score({ completeness: '0.5' }));
  assert.ok(score({ brands: 'Pavesi' }) > score({ brands: '' }));
  assert.ok(score({ serving_quantity: '25' }) > score({ serving_quantity: '' }));
  assert.ok(Number.isFinite(score({ unique_scans_n: '', completeness: '' })));
});

test('dedupeAndSort: stesso prodotto con più codici = una sola voce (la più popolare); ordine per punteggio; tetto', () => {
  const make = (code, score, name = 'Pavesini', brand = 'Pavesi', kcal = 389) => ({ code, name, brand, kcal, protein: 7, carbs: 83, fat: 2.5, serving: 25, flags: '', score, key: `${name.toLowerCase()}|${brand.toLowerCase()}|${Math.round(kcal / 5)}` });
  const { rows, duplicates } = dedupeAndSort([make('1', 50), make('2', 80), make('3', 60, 'Oro Saiwa', 'Saiwa', 470), make('4', 80, 'Girella', 'Motta', 380), make('5', 10, 'Pavesini', 'Pavesi', 389)], 10);
  assert.deepEqual(rows.map(row => row.code), ['2', '4', '3']);                                                                       // a parità di punteggio vince il codice più basso
  assert.equal(duplicates, 2);
  assert.deepEqual(dedupeAndSort([make('1', 5, 'A', 'x', 100), make('2', 9, 'B', 'y', 200), make('3', 7, 'C', 'z', 300)], 2).rows.map(row => row.code), ['2', '3']);   // tetto
});

test('formatRow: una riga di testo con le colonne nell\'ordine del file, e l\'intestazione', () => {
  assert.equal(HEADER, '#fitkia-foods v1');
  const { candidate } = buildCandidate(fields());
  assert.equal(formatRow(candidate), '8013355501520\tPavesini\tPavesi\t389\t7\t83\t2.5\t25\t');
  assert.equal(formatRow({ ...candidate, brand: '', serving: 0, flags: 'a' }), '8013355501520\tPavesini\t\t389\t7\t83\t2.5\t0\ta');
});

test('buildCandidate: ciò che si salva è ciò che si è controllato (kcal intere, macro a un decimale)', () => {
  const { candidate } = buildCandidate(fields({ 'energy-kcal_100g': '389.4', proteins_100g: '7.04', carbohydrates_100g: '82.96', fat_100g: '2.46' }));
  assert.deepEqual([candidate.kcal, candidate.protein, candidate.carbs, candidate.fat], [389, 7, 83, 2.5]);
  assert.equal(evaluateNutrition({ kcal: candidate.kcal, protein: candidate.protein, carbs: candidate.carbs, fat: candidate.fat }).ok, true);
  // Grezzi sommano 100,48 g (ammessi); arrotondati 100,6 g: il file non deve contenere una riga che gli stessi controlli rifiuterebbero.
  const edge = buildCandidate(fields({ 'energy-kcal_100g': '570', 'energy-kj_100g': '', energy_100g: '', proteins_100g: '33.46', carbohydrates_100g: '33.46', fat_100g: '33.56' }));
  assert.equal(edge.reason, 'valori impossibili');
});

// ---- pulizia: doppioni, nomi stranieri, marche finte ----

test('isForeignName: parole francesi e tedesche inequivocabili sì; lettere con dieresi, parole usate in Italia e nomi italiani no', () => {
  for (const foreign of ['Biscuit aux yaourt et miel', 'Kinder Schokolade', 'Tortellini sans gluten', "Lait d'Avoine sans sucres", 'Thunfisch-Salat mit Kichererbsen', 'Pâtes Farfalline']) {
    assert.equal(isForeignName(foreign), true, foreign);
  }
  for (const italian of ['Würstel di puro suino', 'Crêpes', 'Müller yogurt zero pistacchio', 'Spätzle', 'Pasta al pomodoro', 'Pane e olio', 'Nature']) {
    assert.equal(isForeignName(italian), false, italian);
  }
});

test('tidyRows: toglie i doppioni (stesso nome e marca, kcal entro il 10% più 5) e tiene il primo; toglie i nomi stranieri; azzera le marche che non sono marche', () => {
  const rows = [
    { code: '1', name: 'Nutella', brand: 'Ferrero', kcal: 539 },
    { code: '2', name: 'nutella', brand: 'FERRERO', kcal: 546 },                  // lo stesso prodotto (maiuscole a parte): doppione
    { code: '3', name: 'Nutella', brand: 'Ferrero', kcal: 300 },                  // kcal molto diverse: un altro prodotto
    { code: '4', name: 'Nutella', brand: 'Altra', kcal: 539 },                    // un'altra marca
    { code: '5', name: 'Biscuit aux yaourt', brand: 'Alce Nero', kcal: 400 },     // nome francese
    { code: '6', name: 'Yogurt greco', brand: 'Yogurt', kcal: 60 },               // "Yogurt" non è una marca
  ];
  const tidy = tidyRows(rows);
  assert.deepEqual(tidy.rows.map(row => row.code), ['1', '3', '4', '6']);
  assert.deepEqual(tidy.removed, { duplicates: 1, foreign: 1, powders: 0, odd: 0, suspicious: 0, overrides: 0 });
  assert.equal(tidy.brandsCleared, 1);
  assert.equal(tidy.rows.at(-1).brand, '');
  assert.equal(rows[5].brand, 'Yogurt');                                          // l'originale non cambia
  const chain = tidyRows([100, 108, 116, 125].map((kcal, i) => ({ code: String(i), name: 'Pane', brand: 'Coop', kcal })));
  assert.deepEqual(chain.rows.map(row => row.kcal), [100, 125]);                  // si confronta solo con le righe tenute: 108 e 116 sono vicine a 100, 125 no
  const again = tidyRows(tidy.rows);
  assert.deepEqual([again.removed, again.brandsCleared, again.rows.length], [{ duplicates: 0, foreign: 0, powders: 0, odd: 0, suspicious: 0, overrides: 0 }, 0, 4]);   // ripassare non cambia nulla
  assert.deepEqual([...NOT_A_BRAND].sort(), ['bio', 'burro', 'contorno', 'italia', 'italy', 'latte', 'miele', 'mozzarella', 'pasta', 'vegan', 'vegano', 'yogurt']);
});

// ---- le due forme di uno stesso nome (Beta Testing Report, S2): «Caffè» da 1 a 397 kcal per 100 g ----

test('formLabel: preparato o in polvere secondo le kcal, solo per caffè, espresso, tè e cappuccino', () => {
  assert.equal(formLabel('Caffè', 1), 'preparato');
  assert.equal(formLabel('Caffè', 24), 'preparato');                                       // sotto 25
  assert.equal(formLabel('Caffe tostato classico', 397), 'in polvere');
  assert.equal(formLabel('Caffè', 250), 'in polvere');                                      // da 250 a 480
  assert.equal(formLabel('Caffè', 480), 'in polvere');
  assert.equal(formLabel('Espresso 100% arabica', 397), 'in polvere');
  assert.equal(formLabel('Tè verde biologico', 1), 'preparato');
  assert.equal(formLabel('Te al limone', 395), 'in polvere');
  assert.equal(formLabel('Cappuccino', 80), 'preparato');                                  // il cappuccino pronto sta sotto 150
  assert.equal(formLabel('Cappuccino', 149), 'preparato');
  assert.equal(formLabel('Cappuccino', 382), 'in polvere');
});

test('formLabel: anche se il nome dice già «solubile», «macinato», «cialde», «capsule», «liquido» o «istantaneo», con le kcal di una polvere è una polvere (da togliere)', () => {
  for (const [name, kcal] of [['Caffè solubile', 301], ['Caffè macinato per moka', 397], ['Caffè in grani', 397], ['Caffè in cialde Suerte', 397], ['Caffè liquido', 423],
    ['Caffè (in polvere)', 397], ['Cappuccino solubile', 418], ['Cappuccino cialde', 406], ['Tè solubile limone', 396], ['Te al limone capsule', 387], ['Caffè Classico istantaneo', 315]]) {
    assert.equal(formLabel(name, kcal), 'in polvere', `${name} ${kcal}`);
  }
});

test('formLabel: «The», «Thè» e «Thé» sono polvere solo con una parola da tè (limone, pesca, solubile…) e le kcal di una polvere; «The» all\'inglese resta com\'è', () => {
  for (const [name, kcal] of [['The al limone', 386], ['Thè alla pesca solubile', 401], ['The solubile', 388], ['The matcha', 309], ['Thé verde istantaneo', 390]]) assert.equal(formLabel(name, kcal), 'in polvere', `${name} ${kcal}`);
  for (const [name, kcal] of [['The Protein Deal', 393], ['The pandoro of Verona', 401], ['The Black liquorice', 362], ['The nature', 445], ['The Wonder Burger', 166], ['The verde', 31], ['Thè al limone', 33]]) {
    assert.equal(formLabel(name, kcal), null, `${name} ${kcal}`);                           // il tè freddo zuccherato (33 kcal) è una bevanda vera, e nessun «The» inglese è un tè
  }
});

test('formLabel: niente etichetta fuori dalle soglie, per nomi che non cominciano con la famiglia, o se il nome dice già la forma', () => {
  for (const [name, kcal] of [['Caffè', 25], ['Caffè', 100], ['Caffè', 249], ['Caffè', 481], ['Cappuccino', 150], ['Cappuccino', 249]]) assert.equal(formLabel(name, kcal), null, `${name} ${kcal}`);   // soglie
  for (const [name, kcal] of [['Espresso', 502], ['Caffè &Nougatine', 582], ['Caffe vaniglia nocciola', 219], ['Caffè e cioccolato', 546]]) assert.equal(formLabel(name, kcal), null, `${name} ${kcal}`);   // dolci e creme
  for (const [name, kcal] of [['Cioccolato fondente con caffè', 400], ['The Protein Deal', 393], ['Pasta', 350], ['Terrina', 1], ['Caffelatte', 1]]) assert.equal(formLabel(name, kcal), null, `${name} ${kcal}`);   // un'altra famiglia
  for (const [name, kcal] of [['Caffè Istantaneo', 1], ['Caffè in capsule', 1], ['Caffè (preparato)', 1], ['Tè freddo pronto', 30], ['Espresso cialde', 1],
    ['Caffè macinato', 60], ['Cappuccino pronto', 300]]) assert.equal(formLabel(name, kcal), null, `${name} ${kcal}`);                              // la forma c'è già e le kcal non sono quelle di una polvere
});

test('tidyRows: il preparato prende la forma nel nome, una volta sola; la polvere si toglie (nessuno mangia il caffè in polvere)', () => {
  const rows = [{ code: '1', name: 'Caffè', brand: 'Illy', kcal: 397 }, { code: '2', name: 'Caffè', brand: 'Illy', kcal: 1 }, { code: '3', name: 'Pasta', brand: 'Barilla', kcal: 350 }];
  const tidy = tidyRows(rows);
  assert.deepEqual(tidy.rows.map(row => row.name), ['Caffè (preparato)', 'Pasta']);
  assert.equal(tidy.labelled, 1);
  assert.deepEqual(tidy.removed, { duplicates: 0, foreign: 0, powders: 1, odd: 0, suspicious: 0, overrides: 0 });
  assert.equal(rows[0].name, 'Caffè');                                                      // l'originale non cambia
  const again = tidyRows(tidy.rows);
  assert.deepEqual([again.labelled, again.removed, again.rows.map(row => row.name)], [0, { duplicates: 0, foreign: 0, powders: 0, odd: 0, suspicious: 0, overrides: 0 }, ['Caffè (preparato)', 'Pasta']]);   // ripassare non cambia nulla
  assert.equal(tidyRows([{ code: '9', name: 'Caffè '.repeat(30).trim(), brand: '', kcal: 1 }]).labelled, 0);   // un nome già lungo non si allunga oltre il limite
});

test('tidyRows: le righe dal nome da caffè ma dai valori impossibili (un «Caffè» da 583 kcal, un «Cappuccino» da 245) si tolgono; un caffè con latte o un tè zuccherato no', () => {
  const rows = [
    { code: '1', name: 'Caffè', brand: 'Maglio', kcal: 583 }, { code: '2', name: 'Espresso', brand: 'Loacker', kcal: 502 }, { code: '3', name: 'Cappuccino', brand: 'Unilever', kcal: 245 },
    { code: '4', name: 'Espresso', brand: 'Nescafe', kcal: 67 }, { code: '5', name: 'Caffè', brand: 'Conad', kcal: 1 }, { code: '6', name: 'Caffè macchiato', brand: 'Bar', kcal: 4 },
    { code: '7', name: 'Caffè latte', brand: 'DmBio', kcal: 77 }, { code: '8', name: 'Cappuccino', brand: 'Pascià', kcal: 55 }, { code: '9', name: 'Tè', brand: 'Lipton', kcal: 33 },
    { code: '10', name: 'Caffè &Nougatine', brand: 'Venchi', kcal: 582 },
  ];
  const tidy = tidyRows(rows);
  assert.deepEqual(tidy.rows.map(row => row.code), ['5', '6', '7', '8', '9', '10']);
  assert.equal(tidy.removed.odd, 4);
  assert.equal(tidy.removed.powders, 0);
});

test('tidyRows: caffè solubile, macinato, in cialde o capsule e tè istantaneo con le kcal di una polvere si tolgono anche se il nome lo dice già', () => {
  const tidy = tidyRows([
    { code: '1', name: 'Caffè solubile', brand: 'Primia', kcal: 301 }, { code: '2', name: 'Cappuccino solubile', brand: 'Pascià', kcal: 418 }, { code: '3', name: 'The al limone', brand: 'Borbone', kcal: 386 },
    { code: '4', name: 'Caffè Istantaneo', brand: 'Eurospin', kcal: 1 }, { code: '5', name: 'The Protein Deal', brand: 'Enervit', kcal: 393 }, { code: '6', name: 'Caffè macinato', brand: 'Hausbrandt', kcal: 397 },
  ]);
  assert.deepEqual(tidy.rows.map(row => row.code), ['4', '5']);
  assert.equal(tidy.removed.powders, 4);
});

test('tidyRows: una polvere già etichettata (da un ripasso di prima) si toglie lo stesso; un tè, un caffè pronto e un dolce al caffè restano', () => {
  const tidy = tidyRows([
    { code: '1', name: 'Caffè (in polvere)', brand: 'Illy', kcal: 397 }, { code: '2', name: 'Tè verde (preparato)', brand: 'Pompadour', kcal: 1 },
    { code: '3', name: 'Cappuccino', brand: 'Nescafè', kcal: 382 }, { code: '4', name: 'Tè al limone', brand: 'Lipton', kcal: 395 },
    { code: '5', name: 'Espresso', brand: 'Loacker', kcal: 502 }, { code: '6', name: 'Caffe vaniglia nocciola', brand: 'Sammontana', kcal: 219 },
  ]);
  assert.deepEqual(tidy.rows.map(row => row.code), ['2', '6']);                            // tolte: la polvere etichettata, le due da etichettare (cappuccino e tè in polvere) e «Espresso» da 502 kcal
  assert.equal(tidy.removed.powders, 3);
  assert.equal(tidy.removed.odd, 1);
});

test('parseDictionary e formatDictionary: il file letto e riscritto è identico; un\'altra intestazione si rifiuta', () => {
  const text = `${HEADER}\n8013355501520\tPavesini\tPavesi\t389\t7\t83\t2.5\t25\t\n8006890300246\tBirra\tMessina\t37\t0.5\t2.9\t0.1\t0\ta\n`;
  const rows = parseDictionary(text);
  assert.deepEqual(rows[0], { code: '8013355501520', name: 'Pavesini', brand: 'Pavesi', kcal: 389, protein: 7, carbs: 83, fat: 2.5, serving: 25, flags: '' });
  assert.equal(rows[1].flags, 'a');
  assert.equal(formatDictionary(rows), text);
  assert.throws(() => parseDictionary('#fitkia-foods v4\n'), /formato/);
  assert.throws(() => parseDictionary('code\tname\n'), /formato/);
});

// ---- createDictionaryBuilder: la lettura dell'esportazione, riga per riga, senza file (lo script lo alimenta in streaming) ----

/** Un'esportazione in miniatura: più colonne di quelle che servono, in un altro ordine, e il paese nell'elenco con altri. */
const EXPORT_COLUMNS = ['url', 'code', 'product_name', 'brands', 'categories_tags', 'countries_tags', 'serving_quantity', 'energy-kcal_100g', 'energy-kj_100g', 'energy_100g', 'proteins_100g',
  'carbohydrates_100g', 'fat_100g', 'alcohol_100g', 'fiber_100g', 'polyols_100g', 'sugars_100g', 'saturated-fat_100g', 'unique_scans_n', 'completeness', 'popularity_tags', 'states_tags',
  'data_quality_errors_tags', 'image_url'];
const header = EXPORT_COLUMNS.join('\t');
const exportLine = over => { const row = { ...fields(), url: 'http://x', countries_tags: 'en:france,en:italy', image_url: '', ...over }; return EXPORT_COLUMNS.map(name => row[name] ?? '').join('\t'); };
const kinder = over => exportLine({ code: '8000500310427', product_name: 'KINDER BUENO', brands: 'Kinder', 'energy-kcal_100g': '572', 'energy-kj_100g': '2387', energy_100g: '2387',
  proteins_100g: '8.6', carbohydrates_100g: '49.5', fat_100g: '37', unique_scans_n: '300', ...over });

test('createDictionaryBuilder: tiene i prodotti italiani buoni, in ordine di popolarità, senza doppioni, e conta gli scarti per motivo', () => {
  const builder = createDictionaryBuilder({ max: 10 });
  for (const line of [header,
    exportLine({}),                                                                                       // Pavesini: buono
    kinder({}),                                                                                           // Kinder Bueno: buono e più scansionato
    exportLine({ code: '3017620422003', countries_tags: 'en:france' }),                                   // venduto altrove: ignorato, non conta tra gli italiani
    exportLine({ code: '12345', product_name: 'Codice corto' }),                                          // scartato: codice
    exportLine({ code: '8000000000017', 'energy-kcal_100g': '900', 'energy-kj_100g': '', energy_100g: '' }),  // scartato: kcal incoerenti
    exportLine({ code: '8000000000024', unique_scans_n: '3' }),                                           // lo stesso Pavesini con un altro codice: doppione
  ]) builder.addLine(line);
  const { text, report } = builder.finish();
  const lines = text.split('\n');
  assert.equal(lines[0], HEADER);
  assert.deepEqual(lines.slice(1).filter(Boolean).map(line => line.split('\t')[0]), ['8000500310427', '8013355501520']);   // vince il Pavesini con più scansioni
  assert.equal(text.endsWith('\n'), true);
  assert.deepEqual(report, { lines: 6, italian: 5, rejected: { 'codice non valido': 1, 'kcal non coerenti con i macro': 1 }, valid: 3, duplicates: 1, unique: 2,
    tidied: { duplicates: 0, foreign: 0, powders: 0, odd: 0, suspicious: 0, overrides: 0 }, brandsCleared: 0, labelled: 0, brandsUnified: 0, namesTrimmed: 0, cut: 0, written: 2, hidden: 0 });
});

test('createDictionaryBuilder: al preparato dà la forma, la polvere la toglie, e il rapporto conta tutto', () => {
  const builder = createDictionaryBuilder({ max: 10 });
  const coffee = over => exportLine({ product_name: 'Caffè', brands: 'Illy', 'energy-kj_100g': '', energy_100g: '', ...over });
  for (const line of [header,
    coffee({ code: '8000000000055', 'energy-kcal_100g': '397', proteins_100g: '14', carbohydrates_100g: '55', fat_100g: '14', unique_scans_n: '80' }),      // la polvere: più scansioni
    coffee({ code: '8000000000062', 'energy-kcal_100g': '13', proteins_100g: '1', carbohydrates_100g: '2', fat_100g: '0.1', unique_scans_n: '70' }),        // il preparato
  ]) builder.addLine(line);
  const { text, report } = builder.finish();
  assert.deepEqual(text.split('\n').slice(1).filter(Boolean).map(line => line.split('\t')[1]), ['Caffè (preparato)']);
  assert.equal(report.labelled, 1);
  assert.deepEqual(report.tidied, { duplicates: 0, foreign: 0, powders: 1, odd: 0, suspicious: 0, overrides: 0 });
  assert.deepEqual([report.unique, report.cut, report.written], [2, 0, 1]);                // due unici, uno tolto dalla pulizia (la polvere), nessuno dal tetto
});

test('createDictionaryBuilder: il tetto tiene i più popolari e il rapporto dice quanti ne ha tagliati', () => {
  const builder = createDictionaryBuilder({ max: 1 });
  for (const line of [header, exportLine({ unique_scans_n: '5' }), kinder({})]) builder.addLine(line);
  const { text, report } = builder.finish();
  assert.deepEqual(text.split('\n').slice(1).filter(Boolean).map(line => line.split('\t')[0]), ['8000500310427']);
  assert.equal(report.cut, 1);
  assert.equal(report.written, 1);
});

test('createDictionaryBuilder: la pulizia sta prima del tetto e il rapporto la conta', () => {
  const builder = createDictionaryBuilder({ max: 2 });
  for (const line of [header,
    exportLine({}),                                                                                                                      // Pavesini, 389 kcal, 67 scansioni
    exportLine({ code: '8000000000024', 'energy-kcal_100g': '400', 'energy-kj_100g': '', energy_100g: '', unique_scans_n: '3' }),       // lo stesso Pavesini con 400 kcal: un altro codice dello stesso prodotto
    exportLine({ code: '8000000000031', product_name: 'Biscuit aux yaourt', brands: 'Alce Nero', unique_scans_n: '9' }),                // nome francese
  ]) builder.addLine(line);
  const { text, report } = builder.finish();
  assert.deepEqual(text.split('\n').slice(1).filter(Boolean).map(line => line.split('\t')[0]), ['8013355501520']);
  assert.deepEqual(report.tidied, { duplicates: 1, foreign: 1, powders: 0, odd: 0, suspicious: 0, overrides: 0 });
  assert.equal(report.brandsCleared, 0);
  assert.deepEqual([report.unique, report.cut, report.written], [3, 0, 1]);                // tre unici, due tolti dalla pulizia, nessuno dal tetto di 2
});

test('createDictionaryBuilder: righe vuote e fine riga di Windows non rompono nulla; un nome di colonna mancante o un file vuoto fermano tutto', () => {
  const builder = createDictionaryBuilder();
  for (const line of [header + '\r', '', exportLine({}) + '\r', '']) builder.addLine(line);
  assert.equal(builder.finish().report.written, 1);
  assert.throws(() => createDictionaryBuilder().addLine(EXPORT_COLUMNS.filter(name => name !== 'completeness').join('\t')), /completeness/);
  assert.throws(() => createDictionaryBuilder().finish(), /vuota|intestazione/);
});

// ---- regole aggiunte dopo aver guardato campioni del dizionario vero ----

test('cleanProductName: via emoji e alfabeti non latini, virgolette e parentesi spaiate; prima lettera maiuscola; peso scritto prima del numero', () => {
  assert.equal(cleanProductName('Tóòns goût fraise🍓'), 'Tóòns goût fraise');
  for (const foreign of ['劲仔厚豆干泡椒味', 'Шоколад 85% какаова маса', 'ジャン']) assert.equal(cleanProductName(foreign), '', foreign);
  assert.equal(cleanProductName('Prosciutto crudo “riserva'), 'Prosciutto crudo riserva');                         // virgoletta aperta e mai chiusa
  assert.equal(cleanProductName('Farina di grano tenero tipo “00”'), 'Farina di grano tenero tipo “00”');            // a coppie: restano
  assert.equal(cleanProductName('Pizza (margherita'), 'Pizza margherita');
  assert.equal(cleanProductName('uova fresche'), 'Uova fresche');
  assert.equal(cleanProductName("sugo all'astice"), "Sugo all'astice");
  assert.equal(cleanProductName('7up'), '7up');
  assert.equal(cleanProductName('Elledi Wafer Multipack Cacao GR. 50X4'), 'Elledi Wafer Multipack Cacao');
});

test('cleanProductName: via punteggiatura ai bordi, parole URLATE dentro un nome misto, nomi tagliati che restano tutti maiuscoli', () => {
  assert.equal(cleanProductName('Crackers salati Doriano Buono come il pane -'), 'Crackers salati Doriano Buono come il pane');
  assert.equal(cleanProductName('.Yogurt Alla Greca 2% Di Grassi'), 'Yogurt Alla Greca 2% Di Grassi');
  assert.equal(cleanProductName('#stammi Bene'), 'Stammi Bene');
  assert.equal(cleanProductName('& Limoncé'), 'Limoncé');
  assert.equal(cleanProductName('Pasta_'), 'Pasta');
  assert.equal(cleanProductName("'O gnocco napoletano"), "'O gnocco napoletano");                                   // l'apostrofo iniziale è del nome
  assert.equal(cleanProductName('Protein+'), 'Protein+');
  assert.equal(cleanProductName("Glassa all'aceto balsamico di Modena I.G.P."), "Glassa all'aceto balsamico di Modena I.G.P.");
  assert.equal(cleanProductName('PAIN CAMPAGNARD - Grandes tranches'), 'Pain Campagnard - Grandes tranches');
  assert.equal(cleanProductName("L'INTEGRALE RISO su RISO"), "L'integrale Riso su Riso");
  assert.equal(cleanProductName('Pasta DOP BIO UHT'), 'Pasta DOP BIO UHT');                                           // le sigle corte restano
  assert.equal(cleanProductName('Giovanni XXIII'), 'Giovanni XXIII');                                                // i numeri romani anche
  assert.equal(cleanProductName('iBOONI'), 'Ibooni');                                                                // la maiuscola iniziale non deve creare un nome tutto maiuscolo
  assert.equal(cleanProductName('.iPAD KIT'), 'Ipad Kit');
  const cut = cleanProductName('BISCOTTI FROLLINI CON GOCCE DI CIOCCOLATO FONDENTE E NOCCIOLE intere');           // tagliato a 60: il resto in minuscolo sparisce
  assert.ok(cut.length <= 60 && cut !== cut.toUpperCase(), cut);
});

test('cleanBrand: tutto minuscolo diventa con le iniziali maiuscole; via le forme societarie e gli alfabeti non latini', () => {
  assert.equal(cleanBrand('PepsiCo Nederland B.V.'), 'PepsiCo Nederland');
  assert.equal(cleanBrand('Coop Italia S.C.'), 'Coop Italia');
  assert.equal(cleanBrand('Kellogg España S.l.'), 'Kellogg España');
  assert.equal(cleanBrand('Burton’s Biscuit Co.'), 'Burton’s Biscuit');
  assert.equal(cleanBrand('D. Lazzaroni & C.'), 'D. Lazzaroni');
  assert.equal(cleanBrand('CEREAL PARTNERS POLAND sp. z o.o.'), 'Cereal Partners Poland');                           // tagliata a 24: il resto in minuscolo sparisce
  assert.equal(cleanBrand('wasa'), 'Wasa');
  assert.equal(cleanBrand('saint michel'), 'Saint Michel');
  assert.equal(cleanBrand('Danone Belux nv'), 'Danone Belux');
  assert.equal(cleanBrand('Mondelez Schweiz GmbH'), 'Mondelez Schweiz');
  assert.equal(cleanBrand("Acqua Sant'Anna SpA"), "Acqua Sant'Anna");
  assert.equal(cleanBrand('Lindt Sprungli Sas'), 'Lindt Sprungli');
  assert.equal(cleanBrand('Spa'), 'Spa');                                                                          // l'acqua belga: "Spa" da sola non è una forma societaria
  assert.equal(cleanBrand('iGo'), 'iGo');
  assert.equal(cleanBrand('劲仔'), '');
  assert.equal(cleanBrand('Pizz@.it'), '');                                                                        // un indirizzo, non una marca
  assert.equal(cleanBrand('Pasta Zara S.p.A. con sede in Treviso'), 'Pasta Zara');                                 // il taglio a 24 caratteri lascia la forma societaria in coda: va tolta
});

test('evaluateNutrition: fibre (2 kcal/g) e polioli (2,4 kcal/g) spiegano le kcal che 4P+4C+9G non spiegano, e il flag "f" lo dice', () => {
  assert.deepEqual(evaluateNutrition({ kcal: 376, protein: 16, carbs: 19, fat: 18, fiber: 37 }), { ok: true, flags: 'f' });          // farina di cocco: 302 + 2 x 37
  assert.equal(evaluateNutrition({ kcal: 376, protein: 16, carbs: 19, fat: 18 }).reason, 'kcal non coerenti con i macro');             // senza fibre dichiarate no
  assert.deepEqual(evaluateNutrition({ kcal: 237, protein: 0, carbs: 95, fat: 1, polyols: 95 }), { ok: true, flags: 'f' });           // caramelle senza zuccheri: 389 - 1,6 x 95
  assert.deepEqual(evaluateNutrition({ kcal: 389, protein: 7, carbs: 83, fat: 2.5, fiber: 3 }), { ok: true, flags: '' });             // se bastano i macro semplici, nessun flag
  assert.equal(evaluateNutrition({ kcal: 700, protein: 5, carbs: 5, fat: 5, fiber: 500 }).reason, 'kcal non coerenti con i macro');    // fibre assurde: il tetto è la massa che resta fino a 100 g
});

test('evaluateNutrition: gli zuccheri non possono superare i carboidrati, né i grassi saturi i grassi', () => {
  assert.equal(evaluateNutrition({ kcal: 389, protein: 7, carbs: 83, fat: 2.5, sugars: 90 }).reason, 'valori impossibili');
  assert.equal(evaluateNutrition({ kcal: 389, protein: 7, carbs: 83, fat: 2.5, saturated: 5 }).reason, 'valori impossibili');
  assert.equal(evaluateNutrition({ kcal: 389, protein: 7, carbs: 83, fat: 2.5, sugars: 20, saturated: 1 }).ok, true);
});

test('buildCandidate: tutto a zero va bene per acque, bibite senza zuccheri, tè e tisane, sale e dolcificanti; altrove è un dato mancante', () => {
  const zero = categories => buildCandidate(fields({ product_name: 'Prodotto zero', categories_tags: categories, 'energy-kcal_100g': '0', 'energy-kj_100g': '0', energy_100g: '0',
    proteins_100g: '0', carbohydrates_100g: '0', fat_100g: '0' }));
  for (const ok of ['en:beverages,en:waters', 'en:sodas,en:diet-sodas', 'en:artificially-sweetened-beverages', 'en:herbal-teas', 'en:salts', 'en:sweeteners']) assert.equal(zero(ok).ok, true, ok);
  for (const no of ['en:snacks', 'en:cheeses', '', 'en:coffees', 'en:alcoholic-beverages']) assert.equal(zero(no).reason, 'tutto a zero', no);
});

test('buildCandidate: la prova di vita è una scansione o una scheda completa almeno al 45%', () => {
  assert.equal(buildCandidate(fields({ unique_scans_n: '0', completeness: '0.45' })).ok, true);
  assert.equal(buildCandidate(fields({ unique_scans_n: '0', completeness: '0.44' })).reason, 'senza prove di vita');
});

test('buildCandidate: fibre e polioli entrano nel controllo (flag "f"), ma non nella voce salvata', () => {
  const { ok, candidate } = buildCandidate(fields({ product_name: 'Farina di cocco', 'energy-kcal_100g': '376', 'energy-kj_100g': '', energy_100g: '', proteins_100g: '16', carbohydrates_100g: '19', fat_100g: '18', fiber_100g: '37' }));
  assert.equal(ok, true);
  assert.equal(candidate.flags, 'f');
  assert.equal('fiber' in candidate, false);
});

test('scoreCandidate: pesa ciò che conta per chi usa l\'app in Italia (scansioni italiane, prefisso italiano), non solo le scansioni nel mondo', () => {
  const score = over => scoreCandidate(fields({ unique_scans_n: '20', ...over }));
  assert.ok(score({ popularity_tags: 'top-100-it-scans-2026' }) > score({ popularity_tags: 'top-10000-it-scans-2026' }));
  assert.ok(score({ popularity_tags: 'top-10000-it-scans-2026' }) > score({ popularity_tags: '' }));
  assert.equal(score({ popularity_tags: 'top-5000-it-scans-2025,top-500-it-scans-2026,top-100000-it-scans-2026' }), score({ popularity_tags: 'top-500-it-scans-2026' }));   // conta il piazzamento migliore
  assert.ok(score({ popularity_tags: 'top-country-it-scans-2026' }) > score({ popularity_tags: '' }));                // l'Italia è il paese che lo scansiona di più
  assert.ok(score({ popularity_tags: 'top-50-fr-scans-2026' }) === score({ popularity_tags: '' }));                   // i piazzamenti di altri paesi non contano
  assert.ok(score({ code: '8013355501520' }) > score({ code: '3017620422003' }));                                       // prefisso GS1 italiano (800-839)
  assert.ok(score({ code: '80177173' }) > score({ code: '40111122' }));                                                 // anche per i codici corti
  assert.ok(score({ countries_tags: 'en:italy' }) > score({ countries_tags: 'en:france,en:germany,en:italy' }));
  const foreign = score({ code: '3274080005003', unique_scans_n: '1750', countries_tags: 'en:france,en:italy' });      // un prodotto francese famoso nel mondo...
  const local = score({ code: '8002330017620', unique_scans_n: '14', countries_tags: 'en:italy', popularity_tags: 'top-5000-it-scans-2026' });
  assert.ok(local > foreign, `${local} contro ${foreign}`);                                                             // ...non supera uno italiano scansionato in Italia
});

// ---- schema 3: fibre, grassi saturi, sale e zuccheri (formato v2 del file; il v1 resta valido) ----

test('buildCandidate: fibre, grassi saturi, sale e zuccheri per 100 g, arrotondati come nell\'app (1 decimale, il sale 2); uno zero è un dato', () => {
  const { candidate } = buildCandidate(fields({ fiber_100g: '3.14', 'saturated-fat_100g': '1.26', sugars_100g: '5.44', salt_100g: '0.957' }));
  assert.deepEqual([candidate.fiberG, candidate.satFatG, candidate.sugarsG, candidate.saltG], [3.1, 1.3, 5.4, 0.96]);
  const zero = buildCandidate(fields({ fiber_100g: '0', 'saturated-fat_100g': '0', sugars_100g: '0', salt_100g: '0' })).candidate;
  assert.deepEqual([zero.fiberG, zero.satFatG, zero.saltG], [0, 0, 0]);                                           // «0 g di fibre» è un dato
  assert.equal('sugarsG' in zero, false);                    // ma 0 g di zuccheri su 83 g di carboidrati è un «non lo so» (dropPlaceholderZeros): sconosciuto
  const sugarFree = buildCandidate(fields({ product_name: 'Pavesini senza zuccheri', sugars_100g: '0' })).candidate;
  assert.equal(sugarFree.sugarsG, 0);                                                                                     // senza zuccheri: lo zero è vero
  assert.equal(buildCandidate(fields({ fiber_100g: '3,14' })).candidate.fiberG, 3.1);                              // la virgola decimale, come nel resto dell'esportazione
});

test('buildCandidate: un nuovo valore mancante, illeggibile o negativo NON c\'è (sconosciuto, mai zero) e il prodotto resta', () => {
  for (const bad of ['', ' ', 'abc', '-1']) {
    const result = buildCandidate(fields({ fiber_100g: bad, 'saturated-fat_100g': bad, sugars_100g: bad, salt_100g: bad, sodium_100g: bad }));
    assert.equal(result.ok, true, JSON.stringify(bad));
    for (const key of ['fiberG', 'satFatG', 'saltG', 'sugarsG']) assert.equal(key in result.candidate, false, `${key} con ${JSON.stringify(bad)}`);
  }
  assert.equal('fiberG' in buildCandidate(fields()).candidate, false);                                              // colonne assenti del tutto
});

test('buildCandidate: il sale si ricava dal sodio quando manca (sodium_100g è in grammi: sale = sodio × 2,5); se ci sono entrambi vale il sale', () => {
  const salt = over => buildCandidate(fields(over)).candidate.saltG;
  assert.equal(salt({ sodium_100g: '0.4' }), 1);
  assert.equal(salt({ sodium_100g: '0.1' }), 0.25);
  assert.equal(salt({ sodium_100g: '0' }), 0);
  assert.equal(salt({ salt_100g: '0.9', sodium_100g: '0.1' }), 0.9);
  assert.equal(salt({ salt_100g: '', sodium_100g: '0.4' }), 1);
  assert.equal(salt({}), undefined);
});

test('buildCandidate: un nuovo valore che non torna con i macro si scarta da solo (le fibre oltre la massa che resta, il sale oltre 100 g) e il prodotto resta', () => {
  const { ok, candidate } = buildCandidate(fields({ fiber_100g: '60', salt_100g: '150', sugars_100g: '5' }));      // 7 + 83 + 2,5 + 60 supera 100 g
  assert.equal(ok, true);
  assert.equal('fiberG' in candidate, false);
  assert.equal('saltG' in candidate, false);
  assert.equal(candidate.sugarsG, 5);                                                                              // gli altri restano
});

test('formato v2: quattro colonne in più dopo i flag (vuote = sconosciuto); senza nuovi valori il file resta v1, byte per byte come prima', () => {
  assert.equal(HEADER_V2, '#fitkia-foods v2');
  assert.deepEqual(COLUMNS_V2, [...COLUMNS, 'fiberG', 'satFatG', 'saltG', 'sugarsG']);
  const plain = { code: '8013355501520', name: 'Pavesini', brand: 'Pavesi', kcal: 389, protein: 7, carbs: 83, fat: 2.5, serving: 25, flags: '' };
  const rich = { ...plain, code: '8000500310427', name: 'Kinder Bueno', fiberG: 3.1, satFatG: 0, saltG: 0.96 };
  assert.equal(formatRow(plain), '8013355501520\tPavesini\tPavesi\t389\t7\t83\t2.5\t25\t');                        // come prima
  assert.equal(formatRow(plain, true), '8013355501520\tPavesini\tPavesi\t389\t7\t83\t2.5\t25\t\t\t\t\t');
  assert.equal(formatRow(rich, true), '8000500310427\tKinder Bueno\tPavesi\t389\t7\t83\t2.5\t25\t\t3.1\t0\t0.96\t');
  assert.deepEqual(formatOf([plain]), { header: HEADER, columns: COLUMNS });
  assert.deepEqual(formatOf([]), { header: HEADER, columns: COLUMNS });
  assert.deepEqual(formatOf([plain, rich]), { header: HEADER_V2, columns: COLUMNS_V2 });
  assert.equal(formatDictionary([plain]), `${HEADER}\n8013355501520\tPavesini\tPavesi\t389\t7\t83\t2.5\t25\t\n`);
  const lines = formatDictionary([plain, rich]).split('\n');
  assert.equal(lines[0], HEADER_V2);
  assert.ok(lines.slice(1).filter(Boolean).every(line => line.split('\t').length === 13), 'tutte le righe di un file v2 hanno tredici colonne');
});

test('parseDictionary: legge anche il formato v2 (vuoto = sconosciuto, non 0); riscritto è identico; una versione futura si rifiuta', () => {
  const text = `${HEADER_V2}\n8013355501520\tPavesini\tPavesi\t389\t7\t83\t2.5\t25\t\t3.1\t0\t0.96\t\n8006890300246\tBirra\tMessina\t37\t0.5\t2.9\t0.1\t0\ta\t\t\t\t\n`;
  const rows = parseDictionary(text);
  assert.deepEqual(rows[0], { code: '8013355501520', name: 'Pavesini', brand: 'Pavesi', kcal: 389, protein: 7, carbs: 83, fat: 2.5, serving: 25, flags: '', fiberG: 3.1, satFatG: 0, saltG: 0.96 });
  assert.equal('sugarsG' in rows[0], false);                                                                       // vuoto: sconosciuto, non 0
  assert.deepEqual(rows[1], { code: '8006890300246', name: 'Birra', brand: 'Messina', kcal: 37, protein: 0.5, carbs: 2.9, fat: 0.1, serving: 0, flags: 'a' });
  assert.equal(formatDictionary(rows), text);
  assert.throws(() => parseDictionary('#fitkia-foods v4\n'), /formato/);
});

test('tidyRows: i nuovi valori viaggiano con la riga, anche quando il nome prende «(preparato)»', () => {
  const row = { code: '8000000000062', name: 'Caffè', brand: 'Illy', kcal: 13, protein: 1, carbs: 2, fat: 0.1, serving: 0, flags: '', fiberG: 0, saltG: 0.01 };
  assert.deepEqual(tidyRows([row]).rows, [{ ...row, name: 'Caffè (preparato)' }]);
});

test('createDictionaryBuilder: con le colonne salt_100g e sodium_100g (facoltative) il file esce in v2, col sale anche dal solo sodio; il rapporto dice il formato', () => {
  const columns = [...EXPORT_COLUMNS, 'salt_100g', 'sodium_100g'];
  const line = over => { const row = { ...fields(), url: 'http://x', countries_tags: 'en:italy', image_url: '', ...over }; return columns.map(name => row[name] ?? '').join('\t'); };
  const builder = createDictionaryBuilder({ max: 10 });
  for (const input of [columns.join('\t'),
    line({ fiber_100g: '3.14', salt_100g: '0.957' }),                                                              // Pavesini, col sale e le fibre
    line({ code: '8000500310427', product_name: 'KINDER BUENO', brands: 'Kinder', 'energy-kcal_100g': '572', 'energy-kj_100g': '2387', energy_100g: '2387',
      proteins_100g: '8.6', carbohydrates_100g: '49.5', fat_100g: '37', unique_scans_n: '300', sodium_100g: '0.1' }),   // Kinder Bueno: solo il sodio
  ]) builder.addLine(input);
  const { text, format } = builder.finish();
  assert.equal(text.split('\n')[0], HEADER_V2);
  assert.deepEqual(format, { header: HEADER_V2, columns: COLUMNS_V2 });
  const rows = parseDictionary(text);
  assert.deepEqual(rows.map(row => row.code), ['8000500310427', '8013355501520']);
  assert.deepEqual([rows[0].saltG, 'fiberG' in rows[0]], [0.25, false]);
  assert.deepEqual([rows[1].saltG, rows[1].fiberG], [0.96, 3.1]);
});

test('createDictionaryBuilder: sale e sodio sono colonne facoltative (un\'esportazione senza non si ferma); senza nuovi valori il file è v1 come prima', () => {
  assert.deepEqual(OPTIONAL_COLUMNS, ['salt_100g', 'sodium_100g', 'nutriscore_grade']);
  for (const name of OPTIONAL_COLUMNS) assert.equal(NEEDED_COLUMNS.includes(name), false, name);
  const builder = createDictionaryBuilder({ max: 10 });
  for (const input of [header, exportLine({})]) builder.addLine(input);                                            // nessuna colonna del sale e nessun nuovo valore
  const { text, format } = builder.finish();
  assert.equal(text.split('\n')[0], HEADER);
  assert.deepEqual(format, { header: HEADER, columns: COLUMNS });
  assert.ok(text.split('\n').slice(1).filter(Boolean).every(line => line.split('\t').length === 9));
});

// scripts/lib/dictionary.mjs: la pulizia dei prodotti di marca del 2026-12-06 (marche unificate, nomi senza peso e confezione, altre lingue, forme di legumi e cereali).
// Gli esempi sono nomi e marche veri di src/data/foods-it.tsv. Spec: docs/superpowers/specs/2026-12-06-pulizia-prodotti-marca-design.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripPackaging, unifyBrands, brandKey, isForeignName, formLabel, tidyRows, cleanProductName } from '../scripts/lib/dictionary.mjs';

test('stripPackaging: toglie peso, volume e moltiplicatori ovunque nel nome, e la confezione in coda', () => {
  const cases = [
    ['Riso Basmati g 500, Scatola', 'Riso Basmati'],
    ['Philadelphia original spalmabile 62 g. x 2', 'Philadelphia original spalmabile'],
    ['Pasta Bucatini N 5 KG 1, Sacchetto', 'Pasta Bucatini N 5'],
    ['Tenerezze Limone MB 200g x 10', 'Tenerezze Limone MB'],
    ['Pancetta Cubetti Affumicato Leoncini 70gr X2', 'Pancetta Cubetti Affumicato Leoncini'],
    ['Pane Tramezzino GR250 Fiordifo', 'Pane Tramezzino Fiordifo'],
    ['Pasta mista 500g voiello 2015', 'Pasta mista voiello 2015'],
    ['Fior Di Latte 250GR In Busta a Ciuffo LS', 'Fior Di Latte In Busta a Ciuffo LS'],
    ['500G Spirelli con ortica', 'Spirelli con ortica'],
    ['Mozzarella di Bufala Campana AOP - 250 g - Fattoria', 'Mozzarella di Bufala Campana AOP - Fattoria'],
    ['Kinder délice 10x', 'Kinder délice'],
    ['Omogeneizzati nipiol tacchino 80gr x4', 'Omogeneizzati nipiol tacchino'],
    ['Grimbergen 33 cl Double Ambrèe', 'Grimbergen Double Ambrèe'],
  ];
  for (const [raw, clean] of cases) assert.equal(stripPackaging(raw), clean, raw);
});

test('stripPackaging: i grammi di proteine restano, e i nomi senza peso non cambiano', () => {
  for (const name of ['20g High Protein', 'My High 16g protein Yogurt', 'High Protein - Latte scremato UHT 80 g di proteine', 'HiPro 15g proteine', 'Plant 15g Protein Cioccolato',
    'Pizza 4 formaggi', 'Pasta n. 5', 'Fiocchi 5 cereali', 'Spaghetti N°7', 'Nesquik 0% zuccheri', 'Gocciole', '7up', 'Barretta proteica 40 30 30 Cioccolato bianco']) {
    assert.equal(stripPackaging(name), name, name);
  }
  assert.equal(stripPackaging('500 g'), '500 g');                                   // non resterebbe nulla: il nome resta com'era
});

test('cleanProductName usa stripPackaging: il peso in mezzo al nome si toglie anche costruendo il dizionario', () => {
  assert.equal(cleanProductName('Riso Basmati g 500, Scatola'), 'Riso Basmati');
  assert.equal(cleanProductName('Pavesini 200 gr'), 'Pavesini');
});

test('brandKey: accenti, maiuscole, spazi, apostrofi e simboli non contano', () => {
  assert.equal(brandKey("Tesori dell'Arca"), brandKey('Tesori Dell’arca'));
  assert.equal(brandKey('Pam & Panorama'), brandKey('PAM Panorama'));
  assert.equal(brandKey('FiorFiore Coop'), brandKey('Fior Fiore COOP'));
  assert.equal(brandKey('Nestlé'), 'nestle');
  assert.notEqual(brandKey('Conad'), brandKey('Sapori & Idee Conad'));
});

test('unifyBrands: per ogni marca vince la grafia più frequente; a parità quella del prodotto più rilevante (il primo)', () => {
  const rows = [
    { code: '1', brand: 'RIO mare' }, { code: '2', brand: 'Rio Mare' }, { code: '3', brand: 'Rio Mare' }, { code: '4', brand: 'Rio mare' },
    { code: '5', brand: "Tesori dell'Arca" }, { code: '6', brand: 'Tesori Dell’Arca' },
    { code: '7', brand: '' },
  ];
  const { rows: out, changed } = unifyBrands(rows);
  assert.deepEqual(out.map(row => row.brand), ['Rio Mare', 'Rio Mare', 'Rio Mare', 'Rio Mare', "Tesori dell'Arca", "Tesori dell'Arca", '']);
  assert.equal(changed, 3);
  assert.equal(rows[0].brand, 'RIO mare');                                           // l'originale non cambia
  assert.equal(unifyBrands(out).changed, 0);                                         // idempotente
});

test('unifyBrands: toglie la parentesi in coda e applica gli alias delle filiali delle marche grandi', () => {
  const brands = ['Milbona (Lidl)', 'Certossa (LIDL)', 'Barilla G. e R. Fratelli', 'Barilla norge', 'Ferrero Technical', 'Coca-cola Services Sa/nv', 'Nestlé Norge As',
    'Mondelez International', 'Mondelez Italia', 'Lidl Italia', 'Mulino Bianco Barilla', 'Conserve Italia', 'Fratelli Beretta'];
  const { rows } = unifyBrands(brands.map((brand, i) => ({ code: String(i), brand })));
  assert.deepEqual(rows.map(row => row.brand), ['Milbona', 'Certossa', 'Barilla', 'Barilla', 'Ferrero', 'Coca-Cola', 'Nestlé',
    'Mondelez', 'Mondelez', 'Lidl', 'Mulino Bianco', 'Conserve Italia', 'Fratelli Beretta']);   // le marche vere con «Italia» o «Fratelli» nel nome restano
});

test('isForeignName: parole spagnole, scandinave e altre tedesche; «Chili sin carne» e i nomi inglesi restano', () => {
  for (const name of ['Queso rallado Grana Padano', 'Tomates Pelées', 'Bebida de arroz ecológica', 'Prosciutto Crudo geschnitten', 'Gelato Sandwich Vegansk, 8stk', 'Philadelphia so leicht',
    'Paulaner Hefeweissbier Alkoholfree 0,5l flaske', 'Gelato Ris-Is Vanilje Melkefri 1l', 'Macarrones Centeno 100% Bio', 'Universal Gelatina sabor a UVA']) {
    assert.equal(isForeignName(name), true, name);
  }
  for (const name of ['Chili sin carne', 'Pesto with Pistachios', 'Whole Milk Yoghurt delle Alpi', 'Pomodori pelati', 'Riso Arborio', 'Natural burger di merluzzo']) {
    assert.equal(isForeignName(name), false, name);
  }
});

test('formLabel: legumi secchi o lessati secondo le kcal, con il genere giusto', () => {
  assert.equal(formLabel('Ceci', 339), 'secchi');
  assert.equal(formLabel('Ceci biologici', 125), 'lessati');
  assert.equal(formLabel('Lenticchie', 352), 'secche');
  assert.equal(formLabel('Lenticchie Bio', 94), 'lessate');
  assert.equal(formLabel('Fagioli borlotti', 293), 'secchi');
  assert.equal(formLabel('Fagioli Cannellini', 99), 'lessati');
  assert.equal(formLabel('Fave', 356), 'secche');
  assert.equal(formLabel('Piselli', 70), null);                                     // freschi o surgelati: niente «lessati»
  assert.equal(formLabel('Piselli', 300), 'secchi');
  assert.equal(formLabel('Ceci', 200), null);                                        // in mezzo: non si indovina
});

test('formLabel: cereali crudi o cotti secondo le kcal', () => {
  assert.equal(formLabel('Riso', 349), 'crudo');
  assert.equal(formLabel('Riso', 67), 'cotto');
  assert.equal(formLabel('Farro', 118), 'cotto');
  assert.equal(formLabel('Riso carnaroli', 343), 'crudo');
  assert.equal(formLabel('Quinoa', 368), 'crudo');
  assert.equal(formLabel('Riso', 250), null);
});

test('formLabel: niente forma se il nome la dice già, se è un piatto o un altro prodotto, o se non comincia con la famiglia', () => {
  for (const [name, kcal] of [['Ceci lessati', 120], ['Lenticchie secche', 340], ['Riso basmati cotto a vapore', 158], ['Riso basmati pronti in 2 minuti', 160], ['Fagioli in scatola', 90],
    ['Ceci al naturale', 110], ['Piselli surgelati', 70], ['Farina di ceci', 360], ['Zuppa di lenticchie', 80], ['Crema di ceci', 150], ['Riso soffiato', 380], ['Bevanda di riso', 50],
    ['Pasta di lenticchie', 340], ['Hummus di ceci', 300], ['Gallette di riso', 380], ['Insalata di farro', 193], ['Ceci (secchi)', 339],
    ['Pasta e fagioli', 79], ['Latte di riso', 47], ['Orzo solubile', 360], ['Gelato al riso', 140]]) {
    assert.equal(formLabel(name, kcal), null, `${name} ${kcal}`);
  }
});

test('tidyRows: unifica le marche, toglie peso e confezione dai nomi, aggiunge le forme, e ripassare non cambia nulla', () => {
  const rows = [
    { code: '1', name: 'Tonno al naturale', brand: 'Rio Mare', kcal: 101 },
    { code: '2', name: 'Tonno al naturale', brand: 'RIO mare', kcal: 103 },          // stessa marca scritta in un altro modo: ora è un doppione
    { code: '3', name: 'Riso Basmati g 500, Scatola', brand: 'Riso Scotti', kcal: 359 },
    { code: '4', name: 'Ceci', brand: 'Esselunga', kcal: 339 },
    { code: '5', name: 'Ceci', brand: 'Despar', kcal: 126 },
    { code: '6', name: 'Queso rallado Grana Padano', brand: 'Kraft', kcal: 390 },
  ];
  const tidy = tidyRows(rows);
  assert.deepEqual(tidy.rows.map(row => `${row.name} · ${row.brand}`), ['Tonno al naturale · Rio Mare', 'Riso Basmati (crudo) · Riso Scotti', 'Ceci (secchi) · Esselunga', 'Ceci (lessati) · Despar']);
  assert.deepEqual(tidy.removed, { duplicates: 1, foreign: 1, powders: 0, odd: 0, suspicious: 0, overrides: 0 });
  assert.equal(tidy.brandsUnified, 1);
  assert.equal(tidy.namesTrimmed, 1);
  assert.equal(tidy.labelled, 3);
  const again = tidyRows(tidy.rows);
  assert.deepEqual(again.rows, tidy.rows);
  assert.deepEqual([again.removed, again.brandsUnified, again.namesTrimmed, again.labelled], [{ duplicates: 0, foreign: 0, powders: 0, odd: 0, suspicious: 0, overrides: 0 }, 0, 0, 0]);
});

test('stripPackaging: casi limite visti nel file vero', () => {
  assert.equal(stripPackaging('Nostromo Tonno Naturale GR. 80X2+1'), 'Nostromo Tonno Naturale');
  assert.equal(stripPackaging('Yogurt cremoso con frutta frullata Muller 8x 125'), 'Yogurt cremoso con frutta frullata Muller');
  assert.equal(stripPackaging('Baci di Dama - Cookies, 200g (7.05oz)'), 'Baci di Dama - Cookies');
  assert.equal(stripPackaging('Pane Canederli - 400 g - 1 pcs'), 'Pane Canederli');
  assert.equal(stripPackaging('Spaghettoni N°7 Barilla 500 GR, 6 Paquets'), 'Spaghettoni N°7 Barilla');
  assert.equal(stripPackaging('High protein 20g caramello salato'), 'High protein 20g caramello salato');
  assert.equal(stripPackaging('Yogurt Pro High Protein 15g Mix'), 'Yogurt Pro High Protein 15g Mix');
});

test('formLabel: niente forma per snack, piatti e prodotti che solo cominciano con la famiglia', () => {
  for (const [name, kcal] of [['Quinoa soffiata', 380], ['Ceci tostati', 380], ['Fave di cacao', 600], ['Fave fritte', 480], ['Riso torty cocco e cacao', 390], ['Riso su riso croccantezza integrale', 380],
    ['Riso di konjac', 10], ['Riso di cavolfiore con pollo e verdure', 80], ['Riso venere con verdure', 130], ['Riso e lenticchie', 340], ['Lenticchie al pomodoro', 90], ['Riso mandorla', 50]]) {
    assert.equal(formLabel(name, kcal), null, `${name} ${kcal}`);
  }
  assert.equal(formLabel('Riso Su Riso', 433), null);                                // i biscotti di Galbusera
  assert.equal(formLabel('Lenticchie di Castelluccio di Norcia', 330), 'secche');
});

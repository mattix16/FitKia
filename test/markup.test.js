// index.html e input.css: controlli statici (senza DOM) sugli errori più facili quando si cambia il markup:
// id che spariscono mentre il JS li cerca ancora, <dialog> che restano sempre aperte, barra in basso senza l'id su cui lavora il CSS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBackup } from '../src/backup.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const css = readFileSync(join(ROOT, 'src', 'styles', 'input.css'), 'utf8');
const jsFiles = dir => readdirSync(dir, { withFileTypes: true })
  .flatMap(entry => (entry.isDirectory() ? jsFiles(join(dir, entry.name)) : entry.name.endsWith('.js') ? [join(dir, entry.name)] : []));

// Id che il JS cerca ma che NON stanno in index.html perché li crea lui stesso (scrivere qui il motivo di ognuno).
const DYNAMIC_IDS = new Set([
  'weight-guide',   // la riga guida del grafico: la disegna ui/weight.js dentro l'SVG, a ogni ridisegno
]);

test('ogni id che il JS cerca con $(\'…\') o getElementById(\'…\') esiste in index.html', () => {
  const wanted = new Set();
  for (const file of jsFiles(join(ROOT, 'src'))) {
    for (const [, id] of readFileSync(file, 'utf8').matchAll(/(?:\$|getElementById)\('([A-Za-z0-9_-]+)'\)/g)) wanted.add(id);
  }
  assert.ok(wanted.size > 40, `trovati solo ${wanted.size} id: l'espressione regolare non funziona più?`);
  assert.deepEqual([...wanted].filter(id => !DYNAMIC_IDS.has(id) && !html.includes(`id="${id}"`)), []);
});

test('nessuna <dialog> ha un display suo: flex, grid o block la terrebbero sempre aperta (si usa open:flex)', () => {
  const dialogs = [...html.matchAll(/<dialog\b[^>]*\bclass="([^"]*)"/g)].map(match => match[1].split(/\s+/));
  assert.ok(dialogs.length >= 4, `trovate solo ${dialogs.length} <dialog>`);
  for (const classes of dialogs) {
    assert.deepEqual(classes.filter(name => ['flex', 'grid', 'block', 'inline-flex', 'inline-block', 'contents'].includes(name)), []);
  }
});

test('il foglio "Aggiungi alimento" ha tre fasce in quest\'ordine: intestazione con ricerca, centro che scorre, piede con grammi e "Aggiungi"', () => {
  // Il centro ha tre viste: "Aggiungi" (risultati, alimento tuo), "Pasto" (già aggiunti, preferiti) e "Ricetta" (Fase 3); "indietro" sta nell'intestazione, al posto della
  // ricerca, il pulsante «Ricetta» accanto alla ✕, e le barre (del pasto, «Torna alla ricetta», «Salva ricetta») nel piede sopra il picker. Nel picker i tipi di un gruppo
  // (Latte -> Intero, Scremato...) stanno sopra le porzioni, e le azioni di una ricetta scelta sotto le porzioni e sopra i grammi.
  // L'avviso dei refusi («Forse cercavi…») e le marche (chip per filtrare un elenco lungo) stanno tra i Recenti e l'elenco dei risultati: si leggono prima delle righe.
  // Dal 2026-12-06 anche le viste «Alimento tuo» e «Pasto salvato» (con «Salva» nel piede), i pasti salvati trovati cercando sopra i risultati, e nel picker le azioni
  // di un alimento tuo o del dizionario («Modifica», «Copia e correggi») accanto a quelle di una ricetta.
  const order = ['food-dialog-title', 'recipe-new', 'food-close', 'food-search', 'food-meal-back', 'food-scroll', 'food-add-view', 'food-favorite-matches', 'food-suggest', 'food-brands', 'food-results', 'food-more', 'food-big-note',
    'custom-food-offer', 'food-meal-view', 'food-entries', 'favorite-form', 'food-recipe-view', 'recipe-form', 'recipe-ingredients', 'recipe-add-ingredient', 'recipe-summary',
    'food-custom-view', 'custom-food-form', 'food-favorite-view', 'favorite-edit-form', 'favorite-edit-items', 'food-undo', 'food-meal-bar',
    'recipe-picking-bar', 'food-custom-bar', 'custom-food-save', 'food-favorite-bar', 'favorite-edit-save', 'food-recipe-bar', 'recipe-save', 'food-picker', 'food-variants', 'food-portions',
    'food-custom-actions', 'custom-edit', 'food-recipe-actions', 'recipe-edit', 'food-grams', 'food-add'];
  const positions = order.map(id => html.indexOf(`id="${id}"`));
  assert.deepEqual(order.filter((id, index) => positions[index] < 0), [], 'id mancanti nel foglio');
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b), 'le fasce non sono nell\'ordine intestazione, centro, piede');
});

test('i tipi di un alimento sono un gruppo di radio con un nome, e il chip scelto si vede anche da tastiera (input.css)', () => {
  assert.match(html, /<div id="food-variants" role="radiogroup" aria-label="Tipo"/);
  assert.match(css, /\.chip:has\(input:checked\)\s*\{[^}]*ring-deep/);
  assert.match(css, /\.chip:has\(input:focus-visible\)\s*\{[^}]*outline/);
});

test('la barra del pasto è un pulsante nel piede e si ritira con la tastiera (html[data-keyboard] #food-meal-bar)', () => {
  assert.match(html, /<button id="food-meal-bar"/);
  assert.ok(css.includes('html[data-keyboard] #food-meal-bar'));
});

test('il tasto indietro di Android passa dalla pila delle finestre (sheetBack), che nel foglio alimenti usa la scaletta foodPanelBack', () => {
  const main = readFileSync(join(ROOT, 'src', 'main.js'), 'utf8');
  assert.ok(main.indexOf('sheetBack()') > main.indexOf('onHardwareBack('), 'sheetBack() va chiamata dentro il gestore del tasto indietro');
  assert.match(readFileSync(join(ROOT, 'src', 'ui', 'foodPanel.js'), 'utf8'), /openSheet\(\$\('food-dialog'\), \{ onBack: foodPanelBack \}\)/);
});

test('ogni finestra si apre con openSheet (Esc, tocco fuori e «indietro» uguali per tutte): showModal() diretto solo per la fotocamera', () => {
  const direct = jsFiles(join(ROOT, 'src')).flatMap(file => [...readFileSync(file, 'utf8').matchAll(/(\S+)\.showModal\(\)/g)].map(m => m[1]));
  assert.deepEqual(direct.sort(), ['dialog', 'scanDialog']);
});

test('scegliere un alimento non apre la tastiera: foodPanel.js non mette il focus sul campo grammi', () => {
  const panel = readFileSync(join(ROOT, 'src', 'ui', 'foodPanel.js'), 'utf8');
  assert.doesNotMatch(panel, /\$\('food-grams'\)\.focus\(\)/);   // sul telefono coprirebbe metà schermo prima ancora di scegliere la porzione
});

test('non ci sono più <select> né fillOptions: le scelte sono schede (il menu grigio di Android non deve tornare)', () => {
  assert.equal(/<select\b/.test(html), false, 'c\'è ancora una <select> in index.html');
  const stragglers = jsFiles(join(ROOT, 'src')).filter(file => /fillOptions|new Option\(/.test(readFileSync(file, 'utf8')));
  assert.deepEqual(stragglers.map(file => file.slice(ROOT.length + 1)), []);
});

test('la barra in basso ha id="main-nav" e il CSS la ritira quando c\'è la tastiera (html[data-keyboard])', () => {
  assert.match(html, /<nav\b[^>]*\bid="main-nav"/);
  assert.ok(css.includes('html[data-keyboard] #main-nav'));
});

test('Progressi ha la striscia «Stai modificando…» (con «Torna a oggi») prima delle schede (statistiche e peso: il peso segue il giorno aperto)', () => {
  const order = ['progress-banner', 'progress-banner-text', 'progress-banner-back', 'stats-card', 'weight-card'];
  const positions = order.map(id => html.indexOf(`id="${id}"`));
  assert.deepEqual(order.filter((id, index) => positions[index] < 0), [], 'id mancanti in Progressi');
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b), 'la striscia deve stare sopra le schede');
  assert.match(html, /<section id="progress-banner" role="status" class="hidden">/);          // nascosta finché si guarda oggi (come day-banner in Home)
  assert.match(html, /<button id="progress-banner-back" type="button"[^>]*>Torna a oggi<\/button>/);
});

test('foglio alimenti: l\'alimento scelto ha la sua ✕ per scartarlo con un tocco (vale per l\'aggiunta e per la modifica), al posto del vecchio «Annulla modifica»', () => {
  assert.match(html, /<button id="food-picker-close" type="button" aria-label="Annulla la scelta"/);
  const picker = html.slice(html.indexOf('id="food-picker"'));
  const order = ['food-selected', 'food-picker-close', 'food-variants', 'food-grams', 'food-add'].map(id => picker.indexOf(`id="${id}"`));
  assert.ok(order.every(position => position >= 0), 'id mancanti nel picker');
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'la ✕ sta nell\'intestazione dell\'alimento scelto, prima dei tipi, dei grammi e di «Aggiungi»');
  assert.equal(html.includes('food-edit-cancel'), false, 'il vecchio «Annulla modifica» doveva sparire: la ✕ lo sostituisce');
});

test('foglio alimenti: Esc e «indietro» passano dalla scaletta (foodSheetBack) e dalla pila delle finestre (sheetStack.js), che è un modulo dell\'app', () => {
  const panel = readFileSync(join(ROOT, 'src', 'ui', 'foodPanel.js'), 'utf8');
  assert.match(panel, /import \{ foodSheetBack \} from '\.\.\/router\.js'/);
  assert.match(panel, /import \{ openSheet \} from '\.\/sheetStack\.js'/);
  assert.match(panel, /foodSheetBack\(\{/);
  assert.match(panel, /key !== 'Escape'/);                                                           // Esc: la scaletta decide, non il browser (che svuoterebbe la ricerca e chiuderebbe tutto insieme)
  assert.ok(existsSync(join(ROOT, 'src', 'ui', 'sheetStack.js')));
});

test('righe dell\'elenco: il «+» è un pulsante SEPARATO dalla riga (mai dentro): un tocco apre il dettaglio oppure aggiunge, mai tutti e due', () => {
  const panel = readFileSync(join(ROOT, 'src', 'ui', 'foodPanel.js'), 'utf8');
  for (const attribute of ['data-food-id', 'data-recent-id']) {                                         // i risultati e i Recenti
    const start = panel.indexOf(`class="eating-button flex-1 min-w-0" ${attribute}=`);
    assert.ok(start > 0, `non trovo la riga con ${attribute}`);
    const rowEnd = panel.indexOf('</button>', start);                                                    // la riga (il pulsante che apre il dettaglio) finisce qui
    const plus = panel.indexOf('quickAddButton(', start);
    assert.ok(rowEnd > 0 && plus > rowEnd, `${attribute}: il «+» deve venire DOPO la chiusura del pulsante della riga, non dentro`);
    assert.equal(panel.slice(start - 60, start).includes('quickAddButton'), false);
  }
});

// ---------- schema 3: «Dettagli» in Home, i valori facoltativi nel modulo «alimento tuo», la riga dei nuovi valori nell'anteprima ----------
test('Home: sotto i macro c\'è UNA riga «Dettagli» (un <details> chiuso) con fibre, grassi saturi, sale e zuccheri; dashboard.js riscrive la lista e mai il <details>', () => {
  const macros = html.indexOf('id="macros"');
  const details = html.indexOf('<details id="nutrient-details"');
  const brief = html.indexOf('id="today-brief"');
  assert.ok(macros > 0 && details > macros && brief > details, 'ordine: macro, Dettagli, Oggi in breve');
  const block = html.slice(details, html.indexOf('</details>', details));
  assert.equal(/\bopen\b/.test(block.slice(0, block.indexOf('>'))), false);                                    // parte chiusa: si apre con un tocco
  assert.match(block, /<summary[^>]*>[\s\S]*Dettagli/);
  assert.match(block, /<dl id="nutrient-details-list"/);
  const dashboard = readFileSync(join(ROOT, 'src', 'ui', 'dashboard.js'), 'utf8');
  assert.match(dashboard, /const extended = dayExtendedTotals\(day\);/);
  assert.match(dashboard, /\$\('nutrient-details-list'\)\.innerHTML = extendedDetailsMarkup\(extended, nutrientGoals\)/);
  assert.match(block, /<span id="nutrient-details-hint"/);                                                    // l'avviso si vede anche a «Dettagli» chiuso
  assert.equal(/\$\('nutrient-details'\)\.innerHTML/.test(dashboard), false);                                  // il <details> non si riscrive: si richiuderebbe a ogni aggiornamento
});

test('alimento tuo: dopo i grassi, in un <details id="custom-food-extra"> chiuso, i quattro valori facoltativi (fibre, saturi, sale, zuccheri), ognuno col suo errore e nessuno obbligatorio', () => {
  const start = html.indexOf('id="custom-food-form"');
  const form = html.slice(start, html.indexOf('</form>', start));
  // «Salva» sta nel piede del foglio (form="custom-food-form"); dopo gli altri valori vengono porzione e codice a barre.
  const fat = form.indexOf('name="fat"'), extra = form.indexOf('id="custom-food-extra"'), submit = form.indexOf('name="portionLabel"');
  assert.ok(fat > 0 && extra > fat && submit > extra, 'ordine: grassi, altri valori, porzione');
  assert.match(html, /<button id="custom-food-save" type="submit" form="custom-food-form"/);
  for (const name of ['fiberG', 'satFatG', 'saltG', 'sugarsG']) {
    const at = form.indexOf(`name="${name}"`);
    assert.ok(at > extra && at < submit, `${name} sta nei valori facoltativi`);
    assert.match(form, new RegExp(`data-error-for="${name}"`));
    assert.equal(/\brequired\b/.test(form.slice(form.lastIndexOf('<input', at), form.indexOf('>', at))), false, `${name} non è obbligatorio`);
  }
  assert.equal(/<details id="custom-food-extra"[^>]*\bopen\b/.test(form), false);
  const panel = readFileSync(join(ROOT, 'src', 'ui', 'customFoodPanel.js'), 'utf8');
  assert.match(panel, /custom-food-extra'\)\.open = true/);                                                    // un errore là dentro lo apre (sennò non si vede)
  assert.match(panel, /custom-food-extra'\)\.open = false/);                                                   // salvato: si richiude
});

test('foglio alimenti: sotto l\'anteprima kcal e macro c\'è la riga dei nuovi valori noti (vuota se non ce ne sono), scritta da describeExtended', () => {
  assert.ok(html.indexOf('id="food-preview-extra"') > html.indexOf('id="food-preview"'));
  const panel = readFileSync(join(ROOT, 'src', 'ui', 'foodPanel.js'), 'utf8');
  assert.match(panel, /describeExtended/);
  assert.match(panel, /food-preview-extra/);
});

// ---------- ricette (Fase 3): la terza vista del foglio alimenti ----------
const recipeForm = () => {
  const start = html.indexOf('<form id="recipe-form"');
  return html.slice(start, html.indexOf('</form>', start));
};

test('ricette: la vista Ricetta parte nascosta e il suo modulo ha nome, peso dopo la cottura e porzioni, ognuno col suo errore (più quello degli ingredienti, che non ha un campo)', () => {
  assert.match(html, /<div id="food-recipe-view" class="hidden">/);
  const form = recipeForm();
  assert.match(form, /^<form id="recipe-form" novalidate /);                                                  // gli errori li mostra l'app (showFieldErrors), non il browser
  for (const field of ['name', 'cookedWeightG', 'servings']) {
    assert.match(form, new RegExp(`<input name="${field}"`), `${field}: il campo`);
    assert.match(form, new RegExp(`<p data-error-for="${field}" role="alert"`), `${field}: il suo errore`);
  }
  assert.match(form, /<p data-error-for="ingredients" role="alert"/);                                          // «Aggiungi almeno un ingrediente» sta sotto l'elenco
  assert.ok(form.indexOf('data-error-for="ingredients"') > form.indexOf('id="recipe-ingredients"'));
});

test('ricette: il peso dopo la cottura è un numero con decimali, scritto per esteso e con l\'unità, e non è mai «required» (lo dice la validazione, in italiano)', () => {
  const form = recipeForm();
  assert.match(form, /Peso totale dopo la cottura \(g\)/);
  const weight = form.slice(form.indexOf('<input name="cookedWeightG"'), form.indexOf('>', form.indexOf('<input name="cookedWeightG"')));
  assert.match(weight, /type="text" inputmode="decimal"/);
  assert.equal(/\brequired\b/.test(weight), false);
  const servings = form.slice(form.indexOf('<input name="servings"'), form.indexOf('>', form.indexOf('<input name="servings"')));
  assert.match(servings, /inputmode="numeric"/);                                                               // intere: niente tastiera con la virgola
  assert.match(form, /Porzioni <span[^>]*>\(facoltativo\)<\/span>/);                                           // le porzioni si dichiarano facoltative
});

test('ricette: «Salva» sta nel piede ma appartiene al modulo (form="recipe-form"); le barre della ricetta partono nascoste e «Torna alla ricetta» si ritira con la tastiera', () => {
  assert.match(html, /<button id="recipe-save" type="submit" form="recipe-form"/);
  assert.ok(html.indexOf('id="recipe-save"') > html.indexOf('</form>', html.indexOf('<form id="recipe-form"')), '«Salva» sta fuori dal modulo, nel piede');
  assert.match(html, /<div id="food-recipe-bar" class="hidden /);
  assert.match(html, /<button id="recipe-picking-bar" type="button" class="hidden /);
  assert.ok(css.includes('html[data-keyboard] #recipe-picking-bar'));
});

test('ricette: il pulsante «Ricetta» in alto, «Modifica ricetta» nel picker e il testo dell\'«indietro» (cambia con la vista) hanno gli id che il foglio cerca', () => {
  assert.match(html, /<button id="recipe-new" type="button" aria-label="Crea una nuova ricetta"/);
  assert.match(html, /<span id="recipe-new-label">Ricetta<\/span>/);
  assert.match(html, /<span id="food-meal-back-label">Aggiungi altri alimenti<\/span>/);
  assert.match(html, /<div id="food-recipe-actions" class="hidden /);                                         // una ricetta scelta lo mostra, ogni altro alimento no
  assert.match(html, /<button id="recipe-edit" type="button"/);
});

test('ricette: foodPanelBack dà alla scaletta anche «sto scegliendo un ingrediente» e conosce il gradino «torna alla ricetta»', () => {
  const panel = readFileSync(join(ROOT, 'src', 'ui', 'foodPanel.js'), 'utf8');
  assert.match(panel, /foodSheetBack\(\{[^}]*\bpicking\b[^}]*\}\)/);
  assert.match(panel, /step === 'show-recipe'/);
  assert.match(panel, /import \{[^}]*mountRecipePanel[^}]*\} from '\.\/recipePanel\.js'/);
  assert.ok(existsSync(join(ROOT, 'src', 'ui', 'recipePanel.js')));
});

test('codice a barre: il pulsante della fotocamera accanto alla ricerca e la finestra di lettura, l\'unica visibile mentre la pagina è trasparente', () => {
  assert.match(html, /<button id="food-scan" type="button" aria-label="[^"]+" class="hidden /);   // nascosto finché foodPanel.js non vede il plugin (solo app Android)
  assert.ok(html.indexOf('id="food-search"') < html.indexOf('id="food-scan"'));
  assert.ok(html.indexOf('id="food-scan"') < html.indexOf('id="food-scroll"'));
  assert.match(html, /<dialog id="scan-dialog"[^>]*class="[^"]*bg-transparent/);
  assert.match(html, /<button id="scan-cancel"/);
  assert.match(css, /html\.scanning body, html\.scanning dialog:modal\s*\{\s*visibility: hidden;/);   // una modale non eredita la visibilità dal body
  assert.match(css, /html\.scanning #scan-dialog\s*\{\s*visibility: visible;/);
  assert.match(css, /html\.scanning dialog::backdrop\s*\{[^}]*background: transparent/);   // la velatura del foglio non eredita la visibilità: coprirebbe la fotocamera
});

// ---------- Statistiche (Progressi) e obiettivi dei nutrienti (Impostazioni) ----------
test('acqua e integratori stanno in due finestre che si aprono dalla Home (non più in Progressi), con gli stessi id di prima', () => {
  const progress = html.slice(html.indexOf('data-view="progress"'), html.indexOf('data-view="settings"'));
  for (const id of ['water-card', 'supplements-card']) assert.equal(progress.includes(`id="${id}"`), false, id);
  for (const [dialog, inner] of [['water-dialog', 'water-card'], ['supplements-dialog', 'supplements-list']]) {
    const block = html.slice(html.indexOf(`<dialog id="${dialog}"`), html.indexOf('</dialog>', html.indexOf(`<dialog id="${dialog}"`)));
    assert.match(block, new RegExp(`id="${inner}"`));
    assert.match(block, /data-close-dialog/);
    assert.match(html, new RegExp(`data-open-dialog="${dialog}"`));
  }
});

test('Progressi: la card «Statistiche» è la prima, con Settimana/Mese, «‹ ›» con un nome e il corpo che scrive ui/stats.js', () => {
  const page = html.indexOf('data-view="progress"'), stats = html.indexOf('id="stats-card"'), water = html.indexOf('id="weight-card"');
  assert.ok(page > 0 && stats > page && water > stats);
  assert.equal(html.includes('id="history-card"'), false);            // «Ultimi 7 giorni» è diventato il Diario giorno per giorno
  const card = html.slice(stats, water);
  for (const id of ['stats-period', 'stats-prev', 'stats-next', 'stats-title-period', 'stats-dates', 'stats-body']) assert.match(card, new RegExp(`id="${id}"`));
  assert.match(card, /id="stats-prev"[^>]*aria-label="Periodo precedente"/);
  assert.match(card, /id="stats-next"[^>]*aria-label="Periodo successivo"/);
});

test('Impostazioni: la card «Obiettivi dei nutrienti» tra «Obiettivo e attività» e «Dati personali»; le righe le genera settings.js', async () => {
  const goal = html.indexOf('id="goal-card"'), nutrients = html.indexOf('id="nutrient-goals-card"'), personal = html.indexOf('id="personal-card"');
  assert.ok(goal > 0 && nutrients > goal && personal > nutrients);
  assert.match(html.slice(nutrients, personal), /<form id="nutrient-goals-form" novalidate/);
  const { nutrientGoalFieldsMarkup } = await import('../src/ui/settings.js');
  const markup = nutrientGoalFieldsMarkup();
  for (const key of ['fiberG', 'satFatG', 'saltG', 'sugarsG']) {
    assert.match(markup, new RegExp(`name="${key}On"`));
    assert.match(markup, new RegExp(`name="${key}" type="text" inputmode="decimal"`));
    assert.match(markup, new RegExp(`data-error-for="${key}"`));
  }
});

test('il backup e «Elimina tutti i dati» dicono che cosa contengono davvero: un dato in più nel backup va nominato', () => {
  const text = id => html.slice(html.indexOf(`id="${id}"`)).split('</section>')[0].split('</dialog>')[0].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const words = { profile: /profilo/i, logs: /pasti/, habits: /pesate.*acqua|acqua.*pesate/, customFoods: /alimenti/, favorites: /pasti preferiti|ricette/, journal: /note/, measures: /misure/, exercises: /attività/, plans: /pianificat/, labelPhotos: /foto delle etichette/ };
  const contents = Object.keys(buildBackup({ profile: {}, logs: {}, habits: {}, customFoods: [] })).filter(key => !['app', 'schema', 'exportedAt', 'streak'].includes(key));
  assert.deepEqual(contents.sort(), Object.keys(words).sort());
  for (const key of contents) assert.match(text('data-card'), words[key], key);
  for (const word of [/profilo/i, /diario/, /ricette/, /alimenti/, /pesate/, /misure/, /attività/, /note/, /foto/]) assert.match(text('delete-dialog'), word);
});

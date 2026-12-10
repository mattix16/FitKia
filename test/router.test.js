import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewFromHash, backAction, foodSheetBack, settingsSectionFromHash } from '../src/router.js';

test('hash noti -> vista corrispondente; una sezione delle Impostazioni resta nella vista Impostazioni', () => {
  assert.equal(viewFromHash('#diary'), 'diary');
  assert.equal(viewFromHash('#recipes'), 'recipes');
  assert.equal(viewFromHash('#progress'), 'progress');
  assert.equal(viewFromHash('#settings'), 'settings');
  assert.equal(viewFromHash('#settings/goal'), 'settings');
});

test('sezione delle Impostazioni dall\'hash: solo quelle note, solo dentro #settings', () => {
  assert.equal(settingsSectionFromHash('#settings/goal'), 'goal');
  assert.equal(settingsSectionFromHash('#settings/data'), 'data');
  assert.equal(settingsSectionFromHash('#settings'), null);
  assert.equal(settingsSectionFromHash('#settings/boh'), null);
  assert.equal(settingsSectionFromHash('#diary/goal'), null);
  assert.equal(settingsSectionFromHash(undefined), null);
});

test('hash vuoto, sconosciuto o #profile -> home', () => {
  assert.equal(viewFromHash(''), 'home');
  assert.equal(viewFromHash(undefined), 'home');
  assert.equal(viewFromHash('#profile'), 'home');
  assert.equal(viewFromHash('#../etc'), 'home');
});

// ---------- tasto "indietro" di Android ----------
test('indietro: una finestra aperta si chiude per prima, in qualunque pagina e su qualunque giorno', () => {
  for (const view of ['home', 'diary', 'recipes', 'progress', 'settings']) {
    for (const viewedDay of [null, '2026-11-16']) assert.equal(backAction({ hasOpenDialog: true, view, viewedDay }), 'close-dialog', `${view} ${viewedDay}`);
  }
});

test('indietro: da Diario, Ricette, Progressi e Impostazioni si torna alla Home; da una sezione delle Impostazioni all\'elenco; in Home su un giorno passato si torna a oggi', () => {
  assert.equal(backAction({ view: 'diary' }), 'go-home');
  assert.equal(backAction({ view: 'recipes' }), 'go-home');
  assert.equal(backAction({ view: 'progress' }), 'go-home');
  assert.equal(backAction({ view: 'settings', section: 'goal' }), 'go-settings');
  assert.equal(backAction({ view: 'settings', section: 'goal', hasOpenDialog: true }), 'close-dialog');
  assert.equal(backAction({ view: 'settings', viewedDay: '2026-11-16' }), 'go-home');     // prima la pagina, poi il giorno
  assert.equal(backAction({ view: 'home', viewedDay: '2026-11-16' }), 'go-today');
});

test('indietro: dalla Home di oggi, senza finestre, si esce dall\'app; senza dati vale lo stesso', () => {
  assert.equal(backAction({ view: 'home', viewedDay: null }), 'exit');
  assert.equal(backAction({}), 'exit');
  assert.equal(backAction(), 'exit');
});

// ---------- «indietro» nel foglio alimenti (Esc, tasto Indietro di Android, gesto): una scaletta, dal più interno al più esterno ----------
test('foglio alimenti: con un alimento scelto «indietro» lo scarta e torna all\'elenco, prima di qualunque altra cosa', () => {
  assert.equal(foodSheetBack({ pickerOpen: true, view: 'add', searchText: 'pasta' }), 'close-picker');
  assert.equal(foodSheetBack({ pickerOpen: true, view: 'add', searchText: '' }), 'close-picker');
  assert.equal(foodSheetBack({ pickerOpen: true, view: 'meal', searchText: 'pasta' }), 'close-picker');    // anche una voce in modifica nella vista Pasto
});

test('foglio alimenti: nella vista Pasto, senza alimento scelto, si torna ad aggiungere (la ricerca nascosta non conta)', () => {
  assert.equal(foodSheetBack({ view: 'meal', searchText: 'pasta' }), 'show-add');
  assert.equal(foodSheetBack({ view: 'meal' }), 'show-add');
});

test('foglio alimenti: con del testo nella ricerca si svuota la ricerca; una ricerca vuota o di soli spazi non conta', () => {
  assert.equal(foodSheetBack({ view: 'add', searchText: 'pasta' }), 'clear-search');
  assert.equal(foodSheetBack({ searchText: '8000500415573' }), 'clear-search');                             // anche un codice a barre
  for (const searchText of ['', '   ', '\n', undefined, null]) assert.equal(foodSheetBack({ view: 'add', searchText }), 'close-panel', JSON.stringify(searchText));
});

test('foglio alimenti: senza niente da scartare si chiude il foglio; senza dati vale lo stesso', () => {
  assert.equal(foodSheetBack({ pickerOpen: false, view: 'add', searchText: '' }), 'close-panel');
  assert.equal(foodSheetBack({}), 'close-panel');
  assert.equal(foodSheetBack(), 'close-panel');
});

test('foglio alimenti: premendo «indietro» più volte la scaletta è alimento scelto, ricerca, foglio (e dalla modifica di una voce: voce, vista Pasto, foglio)', () => {
  const press = start => {
    let state = start;
    const steps = [];
    for (let i = 0; i < 6 && steps.at(-1) !== 'close-panel'; i++) {
      const step = foodSheetBack(state);
      steps.push(step);
      if (step === 'close-picker') state = { ...state, pickerOpen: false };
      if (step === 'clear-search') state = { ...state, searchText: '' };
      if (step === 'show-add') state = { ...state, view: 'add' };
    }
    return steps;
  };
  assert.deepEqual(press({ pickerOpen: true, view: 'add', searchText: 'yogurt' }), ['close-picker', 'clear-search', 'close-panel']);
  assert.deepEqual(press({ pickerOpen: false, view: 'add', searchText: '' }), ['close-panel']);
  assert.deepEqual(press({ pickerOpen: true, view: 'meal', searchText: 'yogurt' }), ['close-picker', 'show-add', 'clear-search', 'close-panel']);
});

// ---------- ricette (Fase 3): il foglio ha una terza vista, «Ricetta», e un modo «scelgo un ingrediente» della vista Aggiungi ----------
test('indietro dalla vista Ricetta: si torna ad aggiungere (la bozza resta), anche se la ricerca nascosta ha del testo', () => {
  assert.equal(foodSheetBack({ view: 'recipe' }), 'show-add');
  assert.equal(foodSheetBack({ view: 'recipe', searchText: 'pasta' }), 'show-add');     // la ricerca è dell'altra vista: non si svuota di nascosto
  assert.equal(foodSheetBack({ view: 'recipe', searchText: '' }), 'show-add');
});

test('indietro mentre si sceglie un ingrediente: alimento scelto, poi ricerca, poi si torna alla ricetta (mai si chiude il foglio)', () => {
  assert.equal(foodSheetBack({ view: 'add', picking: true, pickerOpen: true, searchText: 'pasta' }), 'close-picker');
  assert.equal(foodSheetBack({ view: 'add', picking: true, searchText: 'pasta' }), 'clear-search');
  for (const searchText of ['', '   ', undefined, null]) assert.equal(foodSheetBack({ view: 'add', picking: true, searchText }), 'show-recipe', JSON.stringify(searchText));
});

test('indietro senza ingredienti da scegliere: invariato (picking assente o falso non cambia la scaletta di prima)', () => {
  assert.equal(foodSheetBack({ view: 'add', picking: false, searchText: '' }), 'close-panel');
  assert.equal(foodSheetBack({ view: 'add', picking: false, searchText: 'pasta' }), 'clear-search');
  assert.equal(foodSheetBack({ view: 'meal', picking: false }), 'show-add');
  assert.equal(foodSheetBack({}), 'close-panel');
});

test('foodSheetBack: dalle viste «Alimento tuo» e «Pasto salvato» si torna ad aggiungere (prima di svuotare la ricerca)', () => {
  for (const view of ['custom', 'favorite']) {
    assert.equal(foodSheetBack({ view, searchText: 'barretta' }), 'show-add');
    assert.equal(foodSheetBack({ view, pickerOpen: true }), 'close-picker');
  }
});

test('Impostazioni a elenco: ogni sezione ha la sua riga, il suo titolo e almeno una scheda in index.html', async () => {
  const { readFileSync } = await import('node:fs');
  const { SETTINGS_SECTIONS } = await import('../src/router.js');
  const { SECTION_TITLES, settingsRowValues } = await import('../src/ui/settingsNav.js');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.deepEqual(Object.keys(SECTION_TITLES).sort(), [...SETTINGS_SECTIONS].sort());
  for (const section of SETTINGS_SECTIONS) {
    assert.match(html, new RegExp(`<a href="#settings/${section}" data-settings-row="${section}"`), section);
    assert.match(html, new RegExp(`data-settings-section="${section}"`), section);
    assert.match(html, new RegExp(`id="settings-value-${section}"`), section);
  }
  const profile = { name: 'Mattia', age: 30, weightKg: 80, heightCm: 180, sex: 'male', goal: 'lose', activity: 'light', targetWeightKg: null, weeklyRateKg: 0.5 };
  const values = settingsRowValues({ profile, meta: { appearance: { theme: 'dark' } } });
  assert.match(values.goal, /^\d[\d.]* kcal$/);
  assert.equal(values.personal, 'Mattia');
  assert.equal(values.appearance, 'Scuro');
  assert.equal(settingsRowValues({ profile, meta: {} }).appearance, 'Automatico');
  assert.equal(settingsRowValues({ profile, meta: { appearance: { theme: 'dark', palette: 'pink' } } }).appearance, 'Scuro · Rosa');
});

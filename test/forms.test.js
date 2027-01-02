// ui/forms.js: le scelte a schede (radio veri) al posto delle <select> di sistema. choiceMarkup è pura: restituisce il markup come testo,
// quindi si prova senza DOM. Radio veri = FormData, validazione e tastiera restano quelli di prima.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choiceMarkup, clearFixedErrors, fillWhenChanged, flashStatus, watchFieldErrors } from '../src/ui/forms.js';
import { showMessage, showUndo } from '../src/ui/toast.js';
import { ACTIVITY_OPTIONS, GOAL_OPTIONS, RATE_OPTIONS, SEX_OPTIONS } from '../src/config.js';

const radios = markup => [...markup.matchAll(/<input\b[^>]*>/g)].map(match => match[0]);
const isChecked = input => /\schecked\b/.test(input);
const valueOf = input => input.match(/value="([^"]*)"/)[1];

test('choiceMarkup: un radio per opzione, tutti con lo stesso name, uno solo selezionato', () => {
  const inputs = radios(choiceMarkup('activity', ACTIVITY_OPTIONS, 'light'));
  assert.equal(inputs.length, ACTIVITY_OPTIONS.length);
  assert.ok(inputs.every(input => input.includes('type="radio"') && input.includes('name="activity"')));
  assert.deepEqual(inputs.filter(isChecked).map(valueOf), ['light']);
});

test('choiceMarkup (lista): ogni opzione è una scheda con titolo e descrizione', () => {
  const markup = choiceMarkup('activity', ACTIVITY_OPTIONS, 'light');
  assert.equal([...markup.matchAll(/<label class="choice/g)].length, ACTIVITY_OPTIONS.length);
  for (const { label, hint } of ACTIVITY_OPTIONS) {
    assert.ok(markup.includes(label), label);
    assert.ok(markup.includes(hint), hint);
  }
});

test('choiceMarkup: neutralizza i caratteri speciali di nomi e descrizioni', () => {
  const markup = choiceMarkup('goal', [{ id: 'x', label: '<b>"A" & B</b>', hint: 'l\'<i>' }], undefined);
  assert.ok(markup.includes('&lt;b&gt;&quot;A&quot; &amp; B&lt;/b&gt;'));
  assert.equal(markup.includes('<b>'), false);
  assert.equal(markup.includes('<i>'), false);
});

test('choiceMarkup: senza selezione (il sesso nell\'onboarding) nessun radio è selezionato', () => {
  assert.equal(radios(choiceMarkup('sex', SEX_OPTIONS, undefined)).some(isChecked), false);
});

test('choiceMarkup (segmentato): gli id numerici del ritmo (0.25, 0.5, 0.75) si selezionano e la descrizione non compare', () => {
  const markup = choiceMarkup('weeklyRateKg', RATE_OPTIONS, 0.5, 'segmented');
  assert.deepEqual(radios(markup).filter(isChecked).map(valueOf), ['0.5']);
  assert.deepEqual(radios(markup).map(valueOf), ['0.25', '0.5', '0.75']);
  for (const { label, hint } of RATE_OPTIONS) {
    assert.ok(markup.includes(label), label);
    assert.equal(markup.includes(hint), false, `${hint} non va nel segmentato`);
  }
});

test('choiceMarkup (chip): una pillola per opzione con solo l\'etichetta, il tipo scelto selezionato (i tipi di un alimento)', () => {
  const options = [{ id: 'latte-ps', label: 'Parzialmente scremato' }, { id: 'latte-soia', label: 'Soia' }];
  const markup = choiceMarkup('food-variant', options, 'latte-soia', 'chips');
  assert.equal([...markup.matchAll(/<label class="chip\b/g)].length, options.length);
  assert.deepEqual(radios(markup).filter(isChecked).map(valueOf), ['latte-soia']);
  assert.ok(options.every(({ label }) => markup.includes(label)));
  assert.equal(markup.includes('choice-mark'), false);
  assert.equal(choiceMarkup('food-variant', [{ id: 'x', label: '<b>' }], 'x', 'chips').includes('<b>'), false);
});

test('choiceMarkup (chip): il chip è relative, così il radio sr-only (assoluto) resta dentro la fila che scorre e non allarga il foglio', () => {
  for (const label of choiceMarkup('food-variant', [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], 'a', 'chips').match(/<label class="[^"]*"/g)) {
    assert.match(label, /\brelative\b/, label);
  }
});

test('choiceMarkup: i radio sono nascosti con sr-only (restano raggiungibili con la tastiera), mai con hidden', () => {
  for (const variant of ['list', 'segmented', 'chips']) {
    for (const input of radios(choiceMarkup('goal', GOAL_OPTIONS, 'lose', variant))) {
      assert.ok(/class="[^"]*\bsr-only\b/.test(input), `${variant}: ${input}`);
      assert.equal(/\bhidden\b/.test(input), false, `${variant}: ${input}`);
    }
  }
});

// ---- gli errori di un campo spariscono appena il campo è valido (Beta Testing Report, S15) ----

/** Un modulo finto: i paragrafi degli errori (<p data-error-for>) e i campi, con quel che serve a clearFixedErrors e a watchFieldErrors. */
function fakeForm(shown) {
  const inputs = Object.fromEntries(Object.keys(shown).map(name => [name, { attrs: { 'aria-invalid': 'true' }, setAttribute(key, value) { this.attrs[key] = value; } }]));
  const paragraphs = Object.entries(shown).map(([name, text]) => ({ textContent: text, getAttribute: key => (key === 'data-error-for' ? name : null) }));
  const listeners = {};
  return { inputs, paragraphs, listeners,
    querySelectorAll: selector => (selector === 'p[data-error-for]' ? paragraphs : []),
    querySelector: selector => inputs[selector.match(/\[name="([^"]+)"\]/)?.[1]] ?? null,
    addEventListener: (type, fn) => { (listeners[type] ??= []).push(fn); },
    fire: type => (listeners[type] ?? []).forEach(fn => fn({ type })) };
}

test('clearFixedErrors: toglie il messaggio dei campi che ora sono validi, lascia quelli ancora sbagliati e non scrive errori nuovi', () => {
  const form = fakeForm({ heightCm: 'Altezza tra 100 e 250 cm.', sex: 'Scegli il sesso.', name: '' });
  clearFixedErrors(form, { sex: 'Scegli il sesso.', age: 'Età tra 10 e 120 anni.' });            // l'altezza è a posto, il sesso no; l'età non ha il suo paragrafo
  assert.deepEqual(form.paragraphs.map(p => p.textContent), ['', 'Scegli il sesso.', '']);
  assert.equal(form.inputs.heightCm.attrs['aria-invalid'], 'false');
  assert.equal(form.inputs.sex.attrs['aria-invalid'], 'true');                                   // ancora sbagliato: resta segnato
  assert.equal(form.inputs.name.attrs['aria-invalid'], 'true');                                  // non aveva un messaggio: non si tocca
});

test('watchFieldErrors: a ogni input e change rilegge il modulo, lo valida e toglie gli errori corretti', () => {
  const form = fakeForm({ heightCm: 'Altezza tra 100 e 250 cm.', sex: 'Scegli il sesso.' });
  const seen = [];
  const values = { heightCm: '99', sex: '' };
  watchFieldErrors(form, raw => { seen.push({ ...raw }); return { errors: Number(raw.heightCm) < 100 ? { heightCm: 'x', sex: 'y' } : raw.sex ? {} : { sex: 'y' } }; }, () => values);
  form.fire('input');                                                                            // ancora sbagliati: niente cambia
  assert.deepEqual(form.paragraphs.map(p => p.textContent), ['Altezza tra 100 e 250 cm.', 'Scegli il sesso.']);
  values.heightCm = '178';
  form.fire('input');                                                                            // l'altezza è a posto
  assert.deepEqual(form.paragraphs.map(p => p.textContent), ['', 'Scegli il sesso.']);
  values.sex = 'male';
  form.fire('change');                                                                           // scelto il sesso: anche i radio mandano change
  assert.deepEqual(form.paragraphs.map(p => p.textContent), ['', '']);
  assert.equal(seen.length, 3);
});

test('fillWhenChanged: riempie la prima volta e quando i valori salvati cambiano; un ridisegno qualsiasi lascia quello che si sta scrivendo', () => {
  const form = {}, other = {};
  const field = { value: '' };
  const draw = (saved, again) => fillWhenChanged(form, saved, () => { field.value = String(saved.kg); }, again);
  assert.equal(draw({ kg: 60 }), true);
  field.value = '58';                                                      // si scrive, senza salvare
  assert.equal(draw({ kg: 60 }), false);
  assert.equal(field.value, '58');
  assert.equal(draw({ kg: 60 }, true), true);                              // la pagina si è riaperta, o si è salvato: si riparte dai valori salvati
  assert.equal(field.value, '60');
  field.value = '58';
  assert.equal(draw({ kg: 62 }), true);                                    // il valore salvato è cambiato altrove
  assert.equal(field.value, '62');
  assert.equal(fillWhenChanged(other, { kg: 62 }, () => {}), true);        // ogni modulo ricorda il suo
});

test('messaggi brevi nello stesso posto: quello nuovo ferma il timer di quello prima, che se no si porterebbe via anche il suo «Annulla»', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  /** Un riquadro dei messaggi finto: un solo contenuto, che si scriva con textContent o con innerHTML. */
  const box = () => { let content = ''; return { get textContent() { return content; }, set textContent(text) { content = text; }, set innerHTML(html) { content = html; }, querySelector: () => ({ addEventListener() {} }) }; };
  const place = box();
  flashStatus(place, 'Avevi già tutto', 4000);
  t.mock.timers.tick(3000);
  showUndo(place, 'Dati ripristinati', () => {}, 15000);
  t.mock.timers.tick(14000);
  assert.match(place.textContent, /Dati ripristinati.*Annulla/s);          // 15 secondi vuol dire 15 secondi
  flashStatus(place, 'Sette giorni di fila', 4000);
  t.mock.timers.tick(3000);
  assert.equal(place.textContent, 'Sette giorni di fila');                 // e al contrario: lo scadere di «Annulla» non porta via il messaggio arrivato dopo
  showMessage(place, 'Si può pianificare solo fino a domani.');
  t.mock.timers.tick(3500);
  assert.match(place.textContent, /solo fino a domani/);
  t.mock.timers.tick(500);
  assert.equal(place.textContent, '');
});

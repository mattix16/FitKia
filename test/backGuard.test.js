// ui/backGuard.js: il tasto Indietro del browser (e di Android, nelle PWA) torna alla pagina prima, e con un foglio aperto lo chiuderebbe «da sotto».
// La guardia aggiunge una voce alla cronologia quando il foglio si apre e, quando «indietro» la toglie, chiede a chi l'ha montata se ha scartato qualcosa:
// se sì la voce si rimette (il foglio resta aperto e il prossimo «indietro» arriva ancora qui), se no il foglio si chiude. Si prova con una cronologia finta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBackGuard } from '../src/ui/backGuard.js';

/** Una cronologia finta: pushState aggiunge una voce, back() toglie l'ultima e spedisce subito un popstate (il vero lo spedisce un attimo dopo). */
function fakeBrowser() {
  const listeners = [];
  const history = {
    entries: ['pagina'],
    pushState(state) { history.entries.push(state); },
    back() { if (history.entries.length > 1) { history.entries.pop(); listeners.forEach(listener => listener({})); } },
  };
  return { history, listen: (type, listener) => { if (type === 'popstate') listeners.push(listener); } };
}

test('arm aggiunge UNA voce alla cronologia anche se chiamato due volte; disarm la toglie senza avvisare chi ascolta', () => {
  const { history, listen } = fakeBrowser();
  const calls = [];
  const guard = createBackGuard({ history, listen, onBack: () => { calls.push('indietro'); return false; } });
  assert.equal(guard.isArmed(), false);
  guard.arm();
  guard.arm();
  assert.equal(history.entries.length, 2);
  assert.equal(guard.isArmed(), true);
  guard.disarm();
  assert.equal(history.entries.length, 1);
  assert.equal(guard.isArmed(), false);
  assert.deepEqual(calls, []);                                          // il popstate che nasce dal nostro stesso back() non conta come «indietro» dell'utente
  guard.disarm();                                                       // di nuovo: non c'è nessuna voce da togliere
  assert.equal(history.entries.length, 1);
});

test('«indietro» con qualcosa da scartare: il foglio resta aperto e la voce si rimette, così il prossimo «indietro» ci arriva ancora', () => {
  const { history, listen } = fakeBrowser();
  const answers = [true, true, false];
  let asked = 0;
  const guard = createBackGuard({ history, listen, onBack: () => { asked++; return answers.shift(); } });
  guard.arm();
  history.back();                                                       // primo «indietro» dell'utente: ha scartato l'alimento scelto
  assert.deepEqual([asked, history.entries.length, guard.isArmed()], [1, 2, true]);
  history.back();                                                       // secondo: ha svuotato la ricerca
  assert.deepEqual([asked, history.entries.length, guard.isArmed()], [2, 2, true]);
  history.back();                                                       // terzo: niente da scartare, chi ascolta chiude il foglio
  assert.deepEqual([asked, history.entries.length, guard.isArmed()], [3, 1, false]);
  guard.disarm();                                                       // il foglio si è chiuso: la voce non c'è più, nessun back() in più
  assert.equal(history.entries.length, 1);
});

test('un popstate quando la guardia non è armata non è affar suo (il router a hash, un altro foglio)', () => {
  const { history, listen } = fakeBrowser();
  let asked = 0;
  createBackGuard({ history, listen, onBack: () => { asked++; return true; } });
  history.entries.push('#diary');                                       // una navigazione che non è nostra
  history.back();
  assert.equal(asked, 0);
});

test('aprire e chiudere il foglio più volte lascia la cronologia com\'era', () => {
  const { history, listen } = fakeBrowser();
  const guard = createBackGuard({ history, listen, onBack: () => false });
  for (let i = 0; i < 4; i++) { guard.arm(); guard.disarm(); }
  assert.equal(history.entries.length, 1);
  guard.arm();
  history.back();                                                       // chiuso dal tasto indietro
  guard.arm();                                                          // riaperto: di nuovo una sola voce
  assert.equal(history.entries.length, 2);
  guard.disarm();
  assert.equal(history.entries.length, 1);
});

test('la voce di cronologia porta uno stato riconoscibile e lo stesso indirizzo (nessun cambio di pagina né di hash)', () => {
  const pushed = [];
  const { history, listen } = fakeBrowser();
  const spy = { ...history, pushState: (...args) => { pushed.push(args); history.pushState(...args); }, back: () => history.back() };
  createBackGuard({ history: spy, listen, onBack: () => false }).arm();
  assert.equal(pushed.length, 1);
  assert.deepEqual(pushed[0][0], { foodSheet: true });
  assert.equal(pushed[0][2], undefined);                                                              // senza un nuovo indirizzo: l'hash (la vista) non cambia
});

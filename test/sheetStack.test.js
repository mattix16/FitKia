// ui/sheetStack.js: una pila sola per tutte le finestre e UNA voce di cronologia finché almeno una è aperta. Si prova con una cronologia finta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSheetStack, onClosed } from '../src/ui/sheetStack.js';

/** Una cronologia finta. back() è ASINCRONO come quello vero: il popstate arriva solo con flush(). */
function setup() {
  const listeners = [];
  const queue = [];
  const entries = [null];
  const fire = () => listeners.forEach(listener => listener({}));
  const history = {
    get state() { return entries.at(-1); },
    pushState(state) { entries.push(state); },
    back() { queue.push(() => { if (entries.length > 1) entries.pop(); fire(); }); },
  };
  const flush = () => { while (queue.length) queue.shift()(); };
  const stack = createSheetStack({ history, listen: (type, listener) => { if (type === 'popstate') listeners.push(listener); }, later: fn => queue.push(fn) });
  const closed = [];
  /** Una finestra finta: close() la chiude e avvisa la pila, come l'evento `close` di una <dialog>. */
  const sheet = (key, onBack) => {
    const it = { key, open: true, onBack, isOpen: () => it.open, close() { if (!it.open) return; it.open = false; closed.push(key); queue.push(() => stack.closed(key)); } };
    stack.opened(it);
    return it;
  };
  return { stack, entries, history, flush, sheet, closed, userBack: () => { history.back(); flush(); }, navigate: () => { entries.push(null); fire(); flush(); } };
}

test('aprire una finestra aggiunge UNA voce, chiuderla la toglie; anche più volte di fila', () => {
  const { entries, sheet, flush } = setup();
  for (let i = 0; i < 3; i++) {
    const it = sheet('acqua');
    assert.equal(entries.length, 2);
    it.close(); flush();
    assert.equal(entries.length, 1);
  }
});

test('«indietro» chiude la finestra in cima e lascia aperta quella sotto, che ha ancora la sua voce', () => {
  const { entries, sheet, closed, userBack, stack } = setup();
  sheet('serie'); sheet('conferma');
  assert.equal(entries.length, 2);                                       // una voce sola per tutte
  userBack();
  assert.deepEqual([closed, entries.length, stack.depth()], [['conferma'], 2, 1]);
  userBack();
  assert.deepEqual([closed, entries.length, stack.depth()], [['conferma', 'serie'], 1, 0]);
});

test('onBack scarta un gradino alla volta: la finestra resta aperta finché ha qualcosa da scartare', () => {
  const answers = [true, true, false];
  const { entries, sheet, closed, userBack } = setup();
  sheet('alimenti', () => answers.shift());
  userBack(); userBack();
  assert.deepEqual([closed, entries.length], [[], 2]);
  userBack();
  assert.deepEqual([closed, entries.length], [['alimenti'], 1]);
});

test('chiudere una finestra e aprirne subito un\'altra: la voce resta una e la seconda non si chiude da sola', () => {
  const { entries, sheet, flush, stack } = setup();
  const first = sheet('serie');
  first.close();
  const second = sheet('alimenti');
  flush();
  assert.deepEqual([second.open, stack.depth(), entries.length], [true, 1, 2]);
});

test('una finestra aperta mentre il nostro back() è in viaggio resta aperta, con la sua voce', () => {
  const { entries, sheet, stack, history, flush } = setup();
  const realBack = history.back;
  let late = null;
  const first = sheet('serie');
  history.back = () => { late = () => realBack(); };                     // il popstate tarda
  first.close(); flush();
  const second = sheet('alimenti');
  late(); flush();
  assert.deepEqual([second.open, stack.depth(), entries.length], [true, 1, 2]);
});

test('una navigazione con la finestra aperta la chiude, e la voce non si toglie (annullerebbe la navigazione)', () => {
  const { entries, sheet, navigate } = setup();
  const it = sheet('acqua');
  navigate();
  assert.equal(it.open, false);
  assert.equal(entries.length, 3);
});

test('release chiude tutto e dice che la voce è nostra (chi naviga la sostituisce); senza finestre dice di no', () => {
  const { entries, sheet, stack, flush } = setup();
  assert.equal(stack.release(), false);
  const it = sheet('serie');
  assert.equal(stack.release(), true);
  flush();
  assert.deepEqual([it.open, entries.length], [false, 2]);               // nessun back(): la voce la sostituisce location.replace
});

test('il pulsante di Android: true se c\'era una finestra, false se no; un popstate senza finestre non è affar nostro', () => {
  const { sheet, stack, flush, entries, navigate, userBack } = setup();
  assert.equal(stack.back(), false);
  sheet('acqua');
  assert.equal(stack.back(), true);
  flush();
  assert.equal(entries.length, 1);
  navigate(); userBack();
  assert.equal(entries.length, 1);
});

test('dopo una ricarica con una finestra aperta la voce c\'è già: aprirne una non ne aggiunge un\'altra', () => {
  const entries = [null, { sheet: true }];
  const stack = createSheetStack({ history: { get state() { return entries.at(-1); }, pushState: state => entries.push(state), back() {} }, listen() {}, later: fn => fn() });
  stack.opened({ key: 'a', close() {}, isOpen: () => true });
  assert.equal(entries.length, 2);
});

test('onClosed: il browser annuncia la chiusura un attimo dopo; se la finestra si è già riaperta, quello che contiene è nuovo e non si tocca', () => {
  const dialog = Object.assign(new EventTarget(), { open: true });
  let cleaned = 0;
  onClosed(dialog, () => { cleaned += 1; });
  dialog.dispatchEvent(new Event('close'));                               // l'annuncio della chiusura di prima, a finestra già riaperta
  assert.equal(cleaned, 0);
  dialog.open = false;
  dialog.dispatchEvent(new Event('close'));
  assert.equal(cleaned, 1);
});

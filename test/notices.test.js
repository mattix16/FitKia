// Gli avvisi della Home (src/ui/notices.js): uno alla volta, calmi, e quelli sul backup dicono dove vivono i dati.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeNotice, noticeMarkup } from '../src/ui/notices.js';
import { emptyMeta } from '../src/meta.js';

const NOW = new Date('2026-12-10T12:00:00');
const key = back => new Date(Date.UTC(2026, 11, 10 - back)).toISOString().slice(0, 10);
const food = { breakfast: [], lunch: [{ id: 'e', foodId: 'pane', name: 'Pane', grams: 50, kcal: 130, protein: 4, carbs: 26, fat: 1 }], dinner: [], snack: [] };
const logs = days => Object.fromEntries(Array.from({ length: days }, (_, back) => [key(back), food]));
const backupDone = back => ({ ...emptyMeta(), lastBackupAt: new Date(NOW.getTime() - back * 86_400_000).toISOString() });
const state = extra => ({ view: 'home', viewedDay: null, profile: { name: 'Ada' }, logs: {}, meta: emptyMeta(), updateReady: false, ...extra });
const IPHONE = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1', platform: 'iPhone', maxTouchPoints: 5, standalone: false };
const notice = (extra, env = {}) => homeNotice(state(extra), env, NOW);

test('un avviso alla volta: prima la versione nuova, poi «Aggiungi alla Home», poi il backup', () => {
  assert.equal(notice({}), null);
  assert.deepEqual(notice({ logs: logs(5), updateReady: true }, IPHONE), { kind: 'update' });
  assert.deepEqual(notice({ logs: logs(5) }, IPHONE), { kind: 'install' });
  assert.deepEqual(notice({ logs: logs(5) }), { kind: 'never' });
  assert.deepEqual(notice({ logs: logs(5), meta: backupDone(40) }), { kind: 'stale', days: 40 });
  assert.deepEqual(notice({ logs: logs(7), meta: backupDone(10) }), { kind: 'milestone', streak: 7 });
});

test('solo in Home, con un profilo e sul giorno di oggi: un giorno passato ha già la sua fascia in cima', () => {
  const due = { logs: logs(5) };
  assert.equal(notice({ ...due, view: 'diary' }), null);
  assert.equal(notice({ ...due, profile: null }), null);
  assert.equal(notice({ ...due, viewedDay: key(1) }), null);
});

test('ogni avviso si chiude o si rimanda; quelli sul backup dicono che i dati stanno solo qui; niente toni urlati', () => {
  const kinds = [{ kind: 'update' }, { kind: 'install' }, { kind: 'never' }, { kind: 'stale', days: 40 }, { kind: 'milestone', streak: 14 }];
  for (const item of kinds) {
    const html = noticeMarkup(item);
    assert.match(html, /data-notice="(later|snooze|dismiss-install)"/, item.kind);
    assert.doesNotMatch(html.replace(/<[^>]+>/g, ''), /!|perd|attenzione/i, item.kind);
    if (item.kind !== 'update' && item.kind !== 'install') assert.match(html, /solo su questo dispositivo/, item.kind);
  }
  assert.match(noticeMarkup({ kind: 'stale', days: 40 }), /40 giorni fa/);
  assert.match(noticeMarkup({ kind: 'milestone', streak: 14 }), /14 giorni di fila/);
  assert.match(noticeMarkup({ kind: 'update' }), /data-notice="update"/);
});

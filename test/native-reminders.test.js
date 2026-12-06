// src/native.js, parte notifiche: il plugin LocalNotifications è un finto che registra le chiamate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { remindersSupported, notificationPermission, requestNotificationPermission, replaceReminders, onReminderTap } from '../src/native.js';
import { isReminderId } from '../src/reminders.js';

async function withNotifications(options, run) {
  const { native = true, display = 'granted', afterRequest = display, pending = [], scheduleFails = false, plugin = true } = options;
  const calls = [];
  const listeners = {};
  const LocalNotifications = {
    checkPermissions: async () => { calls.push(['checkPermissions']); return { display }; },
    requestPermissions: async () => { calls.push(['requestPermissions']); return { display: afterRequest }; },
    getPending: async () => { calls.push(['getPending']); return { notifications: pending }; },
    cancel: async args => { calls.push(['cancel', args]); },
    schedule: async args => { calls.push(['schedule', args]); if (scheduleFails) throw new Error('OS-PLUG-LNOT-0005'); return { notifications: args.notifications.map(({ id }) => ({ id })) }; },
    addListener: (name, listener) => { calls.push(['addListener', name]); listeners[name] = listener; return Promise.resolve({}); },
  };
  globalThis.Capacitor = { isNativePlatform: () => native, Plugins: plugin ? { LocalNotifications } : {} };
  try { return await run({ calls, listeners }); } finally { delete globalThis.Capacitor; }
}

const names = calls => calls.map(([name]) => name);
const PLAN = [
  { id: 7001, at: new Date(2026, 11, 6, 13, 0), title: 'Pranzo', body: 'b', extra: { kind: 'meal', meal: 'lunch' } },
  { id: 7010, at: new Date(2026, 11, 6, 15, 0), title: 'Acqua', body: 'b', extra: { kind: 'water' } },
];

test('nel browser (o senza il plugin) i promemoria non ci sono e nessuna funzione fa nulla', async () => {
  assert.equal(remindersSupported(), false);
  assert.equal(await notificationPermission(), 'unavailable');
  assert.equal(await requestNotificationPermission(), 'unavailable');
  assert.equal(await replaceReminders(PLAN, isReminderId), false);
  onReminderTap(() => {});
  await withNotifications({ native: false }, async ({ calls }) => { assert.equal(remindersSupported(), false); assert.equal(await replaceReminders(PLAN, isReminderId), false); assert.deepEqual(calls, []); });
  await withNotifications({ plugin: false }, async () => assert.equal(remindersSupported(), false));
});

test('permesso: granted / denied / prompt come li dice Android', async () => {
  await withNotifications({ display: 'granted' }, async () => assert.equal(await notificationPermission(), 'granted'));
  await withNotifications({ display: 'denied' }, async () => assert.equal(await notificationPermission(), 'denied'));
  await withNotifications({ display: 'prompt-with-rationale' }, async () => assert.equal(await notificationPermission(), 'prompt'));
  await withNotifications({ display: 'prompt', afterRequest: 'granted' }, async () => assert.equal(await requestNotificationPermission(), 'granted'));
  await withNotifications({ display: 'prompt', afterRequest: 'denied' }, async () => assert.equal(await requestNotificationPermission(), 'denied'));
});

test('replaceReminders: cancella SOLO i promemoria di Fitkia in attesa, poi programma il piano (allowWhileIdle, ora esatta)', async () => {
  const pending = [{ id: 7003 }, { id: 42 }, { id: 7500 }];
  await withNotifications({ pending }, async ({ calls }) => {
    assert.equal(await replaceReminders(PLAN, isReminderId), true);
    assert.deepEqual(names(calls), ['getPending', 'cancel', 'checkPermissions', 'schedule']);
    assert.deepEqual(calls[1][1], { notifications: [{ id: 7003 }, { id: 7500 }] });            // il 42 non è nostro
    const scheduled = calls.at(-1)[1].notifications;
    assert.deepEqual(scheduled.map(n => n.id), [7001, 7010]);
    assert.deepEqual(scheduled[0].schedule, { at: PLAN[0].at, allowWhileIdle: true });
    assert.deepEqual(scheduled[0].extra, { kind: 'meal', meal: 'lunch' });
    assert.equal(scheduled[0].title, 'Pranzo');
  });
});

test('replaceReminders: piano vuoto -> solo cancellazione; senza permesso o con un errore non programma e restituisce false', async () => {
  await withNotifications({ pending: [{ id: 7001 }] }, async ({ calls }) => {
    assert.equal(await replaceReminders([], isReminderId), true);
    assert.deepEqual(names(calls), ['getPending', 'cancel']);
  });
  await withNotifications({ display: 'denied' }, async ({ calls }) => {
    assert.equal(await replaceReminders(PLAN, isReminderId), false);
    assert.equal(names(calls).includes('schedule'), false);
    assert.equal(names(calls).includes('requestPermissions'), false);                          // mai una finestra di permesso senza un tocco
  });
  await withNotifications({ scheduleFails: true }, async () => assert.equal(await replaceReminders(PLAN, isReminderId), false));
});

test('onReminderTap: passa i dati del promemoria toccato; un errore nel gestore non esce', async () => {
  await withNotifications({}, async ({ calls, listeners }) => {
    const seen = [];
    onReminderTap(extra => seen.push(extra));
    assert.deepEqual(calls, [['addListener', 'localNotificationActionPerformed']]);
    listeners.localNotificationActionPerformed({ actionId: 'tap', notification: { id: 7001, extra: { kind: 'meal', meal: 'lunch' } } });
    listeners.localNotificationActionPerformed({ actionId: 'tap', notification: { id: 1 } });
    assert.deepEqual(seen, [{ kind: 'meal', meal: 'lunch' }, {}]);
  });
  await withNotifications({}, async ({ listeners }) => {
    onReminderTap(() => { throw new Error('boom'); });
    assert.doesNotThrow(() => listeners.localNotificationActionPerformed({ notification: { extra: {} } }));
  });
});

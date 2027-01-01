process.env.TZ = 'Europe/Rome'; // le date sono in ora LOCALE: la proviamo con un fuso con l'ora legale
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shiftDayKey } from '../src/log.js';

test('shiftDayKey attraversa mesi, anni e cambi di ora legale', () => {
  assert.equal(shiftDayKey('2026-03-01', -1), '2026-02-28');
  assert.equal(shiftDayKey('2027-01-01', -1), '2026-12-31');
  assert.equal(shiftDayKey('2026-10-26', -1), '2026-10-25');   // giorno in cui finisce l'ora legale
  assert.equal(shiftDayKey('2026-03-29', 1), '2026-03-30');    // giorno in cui inizia
});

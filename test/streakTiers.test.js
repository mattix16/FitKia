// La fiamma che cambia colore con i giorni di fila. STREAK_TIERS (config.js) è l'unica fonte di soglie, nomi e colori: qui i confini di ogni fascia, il prossimo colore,
// le tappe, gli stati speciali (in attesa, salvata da un Recupero), i contrasti in tutti i temi, il disegno e il foglio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STREAK, STREAK_TIERS, STREAK_FROZEN, STREAK_GLINTS } from '../src/config.js';
import { computeStreak, nextStreakStep, streakCalendar, streakStages, streakTier } from '../src/streak.js';
import { emptyDay, addEntry, makeQuickEntry, shiftDayKey, todayKey } from '../src/log.js';
import { streakVisual, tierStyle } from '../src/ui/streakVisual.js';
import { milestoneText, streakBadgeLabel, streakSheetMarkup, stepText } from '../src/ui/streak.js';
import { chroma, contrast, css, distance, resolve, SCENARIOS } from './themes.js';

const TODAY = '2026-12-10';
const full = () => addEntry(emptyDay(), 'lunch', makeQuickEntry({ kcal: 300 }));
/** '1' = registrato, '0' = vuoto; l'ultimo carattere è oggi. */
const diary = (pattern, today = TODAY) => Object.fromEntries([...pattern].map((c, i) => [shiftDayKey(today, i - pattern.length + 1), c === '1' ? full() : emptyDay()]));
const streak = (pattern, today = TODAY) => computeStreak(diary(pattern, today), today);
const row = days => '1'.repeat(days);
const sheet = (pattern, today = TODAY) => { const logs = diary(pattern, today), s = computeStreak(logs, today); return streakSheetMarkup(s, streakCalendar(logs, today, s)); };
const text = html => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const byId = id => STREAK_TIERS.find(tier => tier.id === id);

const EDGES = [[0, 'dormant'], [1, 'spark'], [2, 'spark'], [3, 'warm'], [6, 'warm'], [7, 'steady'], [13, 'steady'], [14, 'golden'], [29, 'golden'],
  [30, 'azure'], [59, 'azure'], [60, 'indigo'], [99, 'indigo'], [100, 'master'], [365, 'master'], [2000, 'master']];

test('confini delle fasce, dal diario al colore: il giorno prima è ancora la fascia di prima', () => {
  for (const [days, id] of EDGES) {
    assert.equal(streakTier(days).id, id, `${days} giorni`);
    if (days <= 400) assert.equal(streakTier(streak(days ? row(days) : '0').current).id, id, `${days} giorni nel diario`);
  }
});

test('la mappa è in ordine, parte da zero e ogni fascia ha nome, colore e forma suoi', () => {
  assert.deepEqual(STREAK_TIERS.map(tier => tier.from), [0, 1, 3, 7, 14, 30, 60, 100]);
  assert.deepEqual(STREAK_TIERS.map(tier => tier.name), ['Brace spenta', 'Scintilla', 'Ritmo', 'Prima settimana', 'Costanza', 'Abitudine', 'Solida', 'Centenario']);
  for (const key of ['id', 'name', 'color']) assert.equal(new Set(STREAK_TIERS.map(tier => tier[key])).size, STREAK_TIERS.length, key);
  assert.equal(new Set(STREAK_TIERS.map(tier => `${tier.scale} ${tier.layers}`)).size, STREAK_TIERS.length, 'la forma cambia da una fascia all\'altra, non solo il colore');
  for (const tier of [...STREAK_TIERS, STREAK_FROZEN]) for (const mode of ['light', 'dark']) {
    assert.equal(tier[mode].length, 2);
    for (const color of tier[mode]) assert.match(color, /^#[0-9A-F]{6}$/, `${tier.name} ${mode}`);
  }
  assert.deepEqual(STREAK.milestones, [3, 7, 14, 30, 60, 100, ...STREAK_GLINTS]);   // i traguardi vengono dalla mappa: niente secondo elenco da tenere in pari
});

test('colori calmi e leggibili: ogni fiamma si stacca dalla scheda negli otto temi, le fasce si distinguono, niente neon', () => {
  const lit = [...STREAK_TIERS, STREAK_FROZEN];
  for (const [name, selectors] of Object.entries(SCENARIOS)) {
    const mode = name.includes('scuro') ? 'dark' : 'light', { surface, ink } = resolve(selectors);
    for (const tier of lit) {
      const [flame] = tier[mode], ratio = contrast(flame, surface);
      assert.ok(ratio >= 3, `${name}: fiamma ${tier.color} sulla scheda = ${ratio.toFixed(2)}:1`);   // vale anche per la spunta (colore della scheda) sui giorni del calendario
      assert.ok(chroma(flame) <= 0.17, `${name}: ${tier.color} è troppo acceso (${chroma(flame).toFixed(3)})`);
      assert.ok(mode === 'light' || contrast(flame, surface) <= 10, `${name}: ${tier.color} abbaglia`);
    }
    assert.ok(contrast(ink, surface) >= 7, `${name}: il numero accanto alla fiamma`);
    for (const a of lit) for (const b of lit) if (a !== b) assert.ok(distance(a[mode][0], b[mode][0]) >= 0.055, `${name}: ${a.color} e ${b.color} si confondono (${distance(a[mode][0], b[mode][0]).toFixed(3)})`);
    assert.ok(distance(STREAK_FROZEN[mode][0], byId('azure')[mode][0]) >= 0.1, `${name}: il ghiaccio somiglia allo zaffiro`);
  }
});

test('il prossimo colore: quanti giorni mancano, al singolare quando è domani, e dopo i 100 le scintille', () => {
  assert.equal(stepText(3), '4 giorni alla fiamma Corallo');
  for (const [days, expected] of [[0, '1 giorno alla fiamma Ambra'], [1, '2 giorni alla fiamma Albicocca'], [6, '1 giorno alla fiamma Corallo'], [7, '7 giorni alla fiamma Miele'],
    [29, '1 giorno alla fiamma Zaffiro'], [30, '30 giorni alla fiamma Lavanda'], [99, '1 giorno alla fiamma Giada'], [100, 'tra 80 giorni'],
    [179, 'tra 1 giorno'], [180, 'tra 185 giorni'], [365, 'Tutte le tappe raggiunte']]) assert.equal(stepText(days), expected, `${days} giorni`);
  assert.deepEqual(nextStreakStep(3), { from: 7, left: 4, tier: byId('steady') });
  assert.deepEqual(nextStreakStep(120), { from: 180, left: 60, tier: null });
  assert.equal(nextStreakStep(365), null);
});

test('le tappe: raggiunte per sempre (vale il record), una sola è quella di adesso, le altre aspettano', () => {
  const view = (current, record) => streakStages({ current, record }).map(({ tier, status }) => `${tier.id}:${status}`);
  assert.deepEqual(view(4, 15), ['spark:reached', 'warm:current', 'steady:reached', 'golden:reached', 'azure:ahead', 'indigo:ahead', 'master:ahead']);
  assert.deepEqual(view(0, 0), ['spark:ahead', 'warm:ahead', 'steady:ahead', 'golden:ahead', 'azure:ahead', 'indigo:ahead', 'master:ahead']);
  assert.equal(view(0, 8).filter(stage => stage.endsWith('reached')).length, 3);   // dopo una pausa i colori guadagnati restano
  assert.equal(view(0, 8).some(stage => stage.endsWith('current')), false);
  assert.deepEqual(view(400, 400).at(-1), 'master:current');
});

test('in attesa: resta il colore della fascia, in trasparenza; spenta: cenere; salvata: ghiaccio con il cristallo', () => {
  const look = (pattern, size) => { const s = streak(pattern); return streakVisual({ days: s.current, state: s.state, size }); };
  const pending = look(row(7) + '0'), active = look(row(7)), dormant = look('0'), frozen = look(row(7) + '01');
  for (const html of [pending, active]) assert.ok(html.includes(tierStyle(byId('steady'))), 'corallo');
  assert.match(pending, /streak-pending/); assert.match(active, /streak-active/);
  assert.equal(/streak-core/.test(pending), false); assert.match(active, /streak-core/);   // in attesa si vede anche senza colori: la fiamma è vuota
  assert.ok(dormant.includes(tierStyle(byId('dormant')))); assert.match(dormant, /streak-dormant/); assert.equal(/streak-core/.test(dormant), false);
  assert.ok(frozen.includes(tierStyle(STREAK_FROZEN))); assert.match(frozen, /streak-frozen/); assert.match(frozen, /streak-crystal/);
  for (const html of [pending, active, dormant]) assert.equal(/streak-crystal/.test(html), false);
});

test('la fiamma si arricchisce con le fasce: luce interna, alone, scintilla, due tinte, filo; l\'alone solo in grande', () => {
  const layers = (days, size) => ['halo', 'inner', 'core', 'glint', 'line'].filter(name => streakVisual({ days, state: 'active_today', size }).includes(`streak-${name}"`)).join(' ');
  assert.equal(layers(1, 76), 'core');
  assert.equal(layers(7, 76), 'halo core');
  assert.equal(layers(14, 76), 'halo inner core glint');
  assert.equal(layers(30, 76), 'halo inner core');
  assert.equal(layers(60, 76), 'halo core');
  assert.equal(layers(100, 76), 'halo core line');
  assert.equal(layers(7, 24), 'core');                                                     // in Home la fiamma è piccola: niente alone
  const gradient = days => /linearGradient/.test(streakVisual({ days, state: 'active_today', size: 76 }));
  assert.deepEqual([59, 60, 99, 100].map(gradient), [false, true, true, false]);
  const glints = days => streakVisual({ days, state: 'active_today', size: 76 }).match(/streak-glint"/g)?.length ?? 0;
  assert.deepEqual([100, 179, 180, 364, 365].map(glints), [0, 0, 1, 1, 2]);                // oltre i 100 il colore resta: una scintilla in più a 180 e a 365 giorni
});

test('accensione: dalla fiamma di prima a quella nuova; se sale di fascia il colore di prima sfuma in quello nuovo', () => {
  const now = { days: 7, state: 'active_today', size: 24 };
  assert.equal(/streak-was|streak-ignite/.test(streakVisual(now)), false);
  const rise = streakVisual({ ...now, was: { days: 6, state: 'pending_today' } });
  assert.match(rise, /streak-ignite/); assert.match(rise, /streak-was/);
  assert.ok(rise.includes(tierStyle(byId('warm'))) && rise.includes(tierStyle(byId('steady'))));
  assert.match(rise, /streak-rise/);                                                       // il bagliore c'è solo quando cambia il colore
  assert.equal(/streak-rise/.test(streakVisual({ days: 5, state: 'active_today', size: 24, was: { days: 4, state: 'pending_today' } })), false);
});

test('i traguardi si dicono una volta, con il colore nuovo', () => {
  assert.equal(milestoneText(7), '7 giorni di fila: la fiamma ora è Corallo.');
  assert.equal(milestoneText(100), '100 giorni di fila: la fiamma ora è Giada.');
  assert.equal(milestoneText(180), '180 giorni di fila: una scintilla in più.');
});

test('il foglio: fascia, barra verso il prossimo colore, tappe, Recupero e regola in breve', () => {
  const html = sheet(row(4)), words = text(html);
  assert.match(words, /Ritmo Fiamma Albicocca/);
  assert.match(words, /Prossimo colore 3 giorni alla fiamma Corallo/);
  assert.match(html, /role="progressbar" aria-label="Prossimo colore" aria-valuemin="0" aria-valuemax="7" aria-valuenow="4" aria-valuetext="3 giorni alla fiamma Corallo"/);
  assert.equal((html.match(/data-stage=/g) ?? []).length, 7);
  assert.equal((html.match(/aria-current="step"/g) ?? []).length, 1);
  for (const words of ['Ambra, da 1 giorno: raggiunta', 'Albicocca, da 3 giorni: adesso', 'Corallo, da 7 giorni: da raggiungere', 'Giada, da 100 giorni: da raggiungere']) assert.ok(text(html).includes(words), words);
  assert.match(words, /Recupero 4\/7/);
  assert.match(words, /Basta un pasto al giorno: i piani di domani non contano\.$/);
  assert.match(text(sheet(row(1))), /Recupero 1\/7/);
  assert.match(text(sheet(row(7))), /Recupero Pronto/);
  assert.match(text(sheet(row(400))), /Tutte le tappe raggiunte/);
  assert.match(text(sheet(row(120))), /Prossima scintilla tra 60 giorni/);
});

test('il foglio dice «Recupero usato» quando ieri è stato salvato, e solo allora', () => {
  assert.match(text(sheet(row(7) + '01')), /Recupero usato/);
  for (const pattern of ['0', row(3), row(7) + '0', row(7) + '00', row(7) + '011']) assert.doesNotMatch(text(sheet(pattern)), /Recupero usato/);
});

test('il calendario racconta i colori: ogni giorno registrato ha quello che la fiamma aveva quel giorno', () => {
  const logs = diary(row(15)), s = computeStreak(logs, TODAY);
  const lengths = streakCalendar(logs, TODAY, s).filter(day => day.status === 'logged').map(day => day.days);
  assert.deepEqual(lengths, Array.from({ length: 15 }, (_, i) => i + 1));
  const html = sheet(row(15));
  for (const id of ['spark', 'warm', 'steady', 'golden']) assert.ok(html.includes(tierStyle(byId(id))), id);
  const saved = diary(row(7) + '01'), after = streakCalendar(saved, TODAY, computeStreak(saved, TODAY));
  assert.deepEqual(after.filter(day => ['logged', 'frozen'].includes(day.status)).map(day => day.days ?? day.status), [1, 2, 3, 4, 5, 6, 7, 'frozen', 8]);   // il giorno salvato non si conta
});

test('il badge dice a voce anche il colore', () => {
  assert.equal(streakBadgeLabel(streak(row(6) + '0')), 'Serie: 6 giorni, fiamma Albicocca, oggi non ancora registrato. Apri i dettagli');
  assert.equal(streakBadgeLabel(streak(row(1))), 'Serie: 1 giorno, fiamma Ambra, oggi registrato. Apri i dettagli');
  assert.equal(streakBadgeLabel(streak(row(7) + '01')), 'Serie: 8 giorni, fiamma Corallo, oggi registrato, ieri salvato da un Recupero. Apri i dettagli');
  assert.equal(streakBadgeLabel(streak('0')), 'Serie: 0 giorni, fiamma spenta, oggi non ancora registrato. Apri i dettagli');
});

test('la mezzanotte è quella del telefono, anche nelle notti del cambio d\'ora: la fascia non cambia da sola', () => {
  const before = process.env.TZ;
  try {
    process.env.TZ = 'Europe/Rome';
    for (const [y, m, d] of [[2026, 2, 29], [2026, 9, 25]]) {                             // 29 marzo (un'ora in meno) e 25 ottobre 2026 (un'ora in più)
      const late = todayKey(new Date(y, m, d, 23, 59)), next = todayKey(new Date(y, m, d + 1, 0, 1));
      assert.equal(next, shiftDayKey(late, 1));
      const logs = diary(row(7), late);
      const [evening, morning] = [computeStreak(logs, late), computeStreak(logs, next)];
      assert.deepEqual([evening.state, evening.current, streakTier(evening.current).id], ['active_today', 7, 'steady']);
      assert.deepEqual([morning.state, morning.current, streakTier(morning.current).id], ['pending_today', 7, 'steady']);
      assert.equal(computeStreak({ ...logs, [next]: full() }, next).current, 8);
    }
  } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; }
});

test('il CSS sceglie solo la coppia del tema: nessun colore della fiamma scritto lì', () => {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const pair = selector => { const from = rules.indexOf('{', rules.indexOf(selector)); return rules.slice(from, rules.indexOf('}', from)); };
  assert.match(pair('\n.tier {'), /--flame: var\(--flame-light\); --glow: var\(--glow-light\)/);
  for (const selector of [':root:not([data-theme="light"]) .tier {', ':root[data-theme="dark"] .tier {']) assert.match(pair(selector), /--flame: var\(--flame-dark\); --glow: var\(--glow-dark\)/, selector);
  for (const tier of [...STREAK_TIERS, STREAK_FROZEN]) for (const color of [...tier.light, ...tier.dark]) assert.equal(css.toUpperCase().includes(color), false, color);
  assert.equal(tierStyle(byId('steady')), `--flame-light:${byId('steady').light[0]};--glow-light:${byId('steady').light[1]};--flame-dark:${byId('steady').dark[0]};--glow-dark:${byId('steady').dark[1]}`);
});

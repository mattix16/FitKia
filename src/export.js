// Esportazione del diario per il nutrizionista: CSV (per Excel) e PDF (da leggere). Logica PURA: riceve lo stato e restituisce il contenuto del file.
// Scaricare o condividere il file è compito della UI (ui/export.js). Nessuna rete: tutto si genera sul dispositivo.
import { MEALS, MACRO_KEYS, EXTENDED_NUTRIENTS, EXPORT_RANGES, MEASURES } from './config.js';
import { dayEntries, dayExtendedTotals, dayMacroTotals, dayTotals, sumEntries, emptyDay, shiftDayKey, todayKey, isQuickEntry, unknownMacros } from './log.js';
import { roundTo } from './nutrition.js';
import { exportSummary } from './exportSummary.js';
import { BAND_TEXT } from './targetBand.js';
import { journalOn, moodLabel } from './journal.js';
import { measuresOn } from './measures.js';
import { exercisesOn, burnedOn } from './exercise.js';
import { PdfDocument } from './pdf.js';
import { formatCoverage, formatInt } from './numbers.js';
import { unitOf } from './units.js';

const parseKey = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const longDate = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const plainDate = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
const monthYear = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' });
const one = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });
const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n, single, many) => `${formatInt(n)} ${n === 1 ? single : many}`;
const MACRO_LABELS = { protein: 'Proteine', carbs: 'Carboidrati', fat: 'Grassi' };

const weightOn = (habits, date) => habits.weight.find(entry => entry.date === date)?.kg ?? null;
const waterOn = (habits, date) => habits.water[date] ?? 0;

/**
 * I giorni da esportare, dal più vecchio: quelli del periodo (`days` giorni di calendario fino a `today` compreso; null = tutto) che hanno almeno
 * un dato (un alimento, una nota o un umore, acqua, una pesata, una misura o un'attività). Un giorno vuoto non serve al nutrizionista.
 */
export function exportDays({ logs, habits, journal = {}, measures = [], exercises = {} }, rangeId, today = todayKey()) {
  const range = EXPORT_RANGES.find(r => r.id === rangeId) ?? EXPORT_RANGES[0];
  const from = range.days === null ? '0000-00-00' : shiftDayKey(today, 1 - range.days);
  const dates = new Set([
    ...Object.entries(logs).filter(([, day]) => dayEntries(day).length > 0).map(([date]) => date),
    ...Object.keys(journal),
    ...Object.entries(habits.water).filter(([, ml]) => ml > 0).map(([date]) => date),
    ...habits.weight.map(entry => entry.date),
    ...measures.map(item => item.date),
    ...Object.keys(exercises),
  ]);
  return [...dates].filter(date => date >= from && date <= today).sort();
}

/** Nome del file con la data LOCALE: fitkia-diario-2026-12-06.csv / .pdf */
export const exportFileName = (extension, now = new Date()) => `fitkia-diario-${now.toLocaleDateString('sv-SE')}.${extension}`;

// ---------------------------------------------------------------- CSV

/** Numero per Excel in italiano: virgola decimale, niente separatore delle migliaia. null/undefined = cella vuota (dato sconosciuto, MAI 0). */
const csvNumber = (n, decimals = 1) => (typeof n === 'number' && Number.isFinite(n) ? String(roundTo(n, decimals)).replace('.', ',') : '');

/** Una cella CSV: tra virgolette se contiene ; " o a capo. Un testo che inizia con = + - @ (anche dopo uno spazio, o nella forma larga ＝) prende un apostrofo davanti,
 *  così Excel non lo esegue come formula (il nome di un alimento o una nota li scrive l'utente, o chi gli ha mandato un backup). */
export function csvCell(value) {
  let text = String(value ?? '');
  if (/^\s*[=+\-@＝＋－＠]|^[\t\r\n]/.test(text)) text = `'${text}`;
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const CSV_COLUMNS = ['Data', 'Tipo', 'Pasto', 'Alimento', 'Quantità', 'Unità', 'kcal', 'Proteine (g)', 'Carboidrati (g)', 'Grassi (g)',
  ...EXTENDED_NUTRIENTS.map(n => `${n.label} (g)`), 'Acqua (ml)', 'Peso (kg)', 'Umore', 'Note',
  ...MEASURES.map(measure => `${measure.label} (cm)`), 'Attività (kcal)', 'Attività', 'Dati parziali'];          // le colonne nuove si aggiungono in fondo: i fogli già fatti restano a posto

const extendedCells = source => EXTENDED_NUTRIENTS.map(({ key, decimals }) => csvNumber(source[key], decimals));

/** Le somme del giorno a cui manca il dato di qualche alimento: «Fibre 2 su 5 alimenti, Sale 4 su 5 alimenti». Quello che nessuno dice non c'è: la sua cella è vuota. */
const partialTotals = totals => [...MACRO_KEYS.map(key => [key, MACRO_LABELS[key]]), ...EXTENDED_NUTRIENTS.map(({ key, label }) => [key, label])]
  .filter(([key]) => totals[key].knownCount > 0 && totals[key].knownCount < totals[key].totalCount)
  .map(([key, label]) => `${label} ${formatCoverage(totals[key].knownCount, totals[key].totalCount)}`).join(', ');

/**
 * Il CSV del periodo: una riga per alimento e una riga «Totale giorno» per ogni giorno (con acqua, peso, umore e nota).
 * Separatore ";" e BOM UTF-8: Excel in italiano lo apre con le colonne giuste e gli accenti leggibili. Righe chiuse da \r\n (come vuole il formato).
 */
export function buildCsv(state, dates) {
  const rows = [CSV_COLUMNS];
  for (const date of dates) {
    const day = state.logs[date] ?? emptyDay();
    const shownDate = parseKey(date).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
    for (const meal of MEALS) {
      for (const entry of day[meal.id] ?? []) {
        rows.push([shownDate, 'Alimento', meal.label, entry.name, ...(isQuickEntry(entry) ? ['', ''] : [csvNumber(entry.grams), unitOf(entry)]),   // aggiunta rapida: niente quantità (i grammi salvati sono finti)
          csvNumber(entry.kcal, 0), ...MACRO_KEYS.map(key => (unknownMacros(entry).includes(key) ? '' : csvNumber(entry[key]))), ...extendedCells(entry), '', '', '', '', ...MEASURES.map(() => ''), '', '', '']);
      }
    }
    const totals = { ...dayMacroTotals(day), ...dayExtendedTotals(day) };
    const known = (key, decimals) => (totals[key].knownCount > 0 ? csvNumber(totals[key].value, decimals) : '');   // nessun alimento, o nessuno che lo dice: vuota, mai 0
    const { note, mood } = journalOn(state.journal ?? {}, date);
    const water = waterOn(state.habits, date);
    const measured = measuresOn(state.measures ?? [], date);
    const done = exercisesOn(state.exercises, date);
    rows.push([shownDate, 'Totale giorno', '', '', '', '', dayEntries(day).length > 0 ? csvNumber(dayTotals(day).kcal, 0) : '',
      ...MACRO_KEYS.map(key => known(key, 1)), ...EXTENDED_NUTRIENTS.map(({ key, decimals }) => known(key, decimals)),
      water > 0 ? String(water) : '', csvNumber(weightOn(state.habits, date)), moodLabel(mood), note, ...MEASURES.map(({ id }) => csvNumber(measured[id])),
      ...(done.length > 0 ? [csvNumber(burnedOn(state.exercises, date), 0), done.map(item => item.name).join(', ')] : ['', '']), partialTotals(totals)]);
  }
  return `\ufeff${rows.map(row => row.map(csvCell).join(';')).join('\r\n')}\r\n`;
}

// ---------------------------------------------------------------- PDF

/** Un macro di una voce: «—» se «Solo calorie» non lo dice. */
const macroText = (entry, key) => (unknownMacros(entry).includes(key) ? '—' : one.format(entry[key]));

/** Il periodo a parole: "dal 7 novembre 2026 al 6 dicembre 2026" (o "il 6 dicembre 2026" se è un giorno solo). */
export function describePeriod(dates) {
  if (dates.length === 0) return 'nessun giorno';
  const [first, last] = [dates[0], dates.at(-1)];
  return first === last ? `il ${plainDate.format(parseKey(first))}` : `dal ${plainDate.format(parseKey(first))} al ${plainDate.format(parseKey(last))}`;
}

const GREY = [90, 90, 100];
const signed = (n, unit) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${one.format(Math.abs(n))} ${unit}`;

/** I quattro numeri che si cercano per primi. Senza il dato c'è «—» e il perché. */
function keyTiles({ average, foodDays, daysInTarget, goalKcal, macroGoals, weight }, bodyKg) {
  const none = { value: '—', note: 'nessun giorno intero' };
  const protein = average?.protein ?? null;
  return [
    { label: 'Calorie, media al giorno', ...(average ? { value: `${formatInt(average.kcal)} kcal`, note: `obiettivo ${formatInt(goalKcal)} kcal` } : none) },
    { label: 'Giorni nel target', ...(average ? { value: `${daysInTarget} su ${foodDays}`, note: BAND_TEXT } : none) },
    { label: 'Peso, media di 7 giorni', ...(weight === null ? { value: '—', note: 'nessuna pesata' }
      : { value: `${one.format(weight.last.kg)} kg`, note: weight.changeKg === null ? 'una sola pesata' : `${weight.changeKg === 0 ? 'stabile' : signed(weight.changeKg, 'kg')} dal ${dayMonth(weight.first.date)}` }) },
    { label: 'Proteine, media al giorno', ...(protein === null ? { value: '—', note: average ? 'nessun giorno le dice tutte' : none.note }
      : { value: `${formatInt(protein)} g`, note: `${one.format(protein / bodyKg)} g/kg, obiettivo ${formatInt(macroGoals.protein)} g` }) },
  ];
}

const dayMonth = date => parseKey(date).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });

/** La tabella delle medie: kcal, macro e nutrienti estesi, ognuno con l'obiettivo e con su quanto si basa. Una media su dati parziali è «almeno». */
function averageRows({ average, foodDays, macroDays, goalKcal, macroGoals, nutrients }) {
  const grams = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });
  const macroBasis = macroDays === foodDays ? plural(foodDays, 'giorno', 'giorni') : `${macroDays} giorni su ${foodDays}`;
  return [
    ['Calorie', `${formatInt(average.kcal)} kcal`, `${formatInt(goalKcal)} kcal`, plural(foodDays, 'giorno', 'giorni')],
    ...MACRO_KEYS.map(key => [MACRO_LABELS[key], average[key] === null ? '—' : `${formatInt(average[key])} g`, `${formatInt(macroGoals[key])} g`, macroBasis]),
    ...nutrients.map(({ label, perDay, percent, goal }) => [label,
      perDay === null ? '—' : `${percent < 100 ? 'almeno ' : ''}${grams.format(perDay)} g`,
      goal === null ? '—' : `${goal.kind === 'min' ? 'almeno' : 'al massimo'} ${grams.format(goal.grams)} g`,
      perDay === null ? 'nessun alimento' : percent < 100 ? `${percent}% degli alimenti` : 'tutti gli alimenti']),
  ];
}

/** Il peso (media di 7 giorni) e le misure: dove erano all'inizio del periodo e dove sono alla fine. */
function bodyRows({ weight, measures }, shortDay) {
  const row = (label, first, last, change, unit) => [label, change === null ? '—' : `${one.format(first.value)} ${unit}, ${shortDay(first.date)}`,
    `${one.format(last.value)} ${unit}, ${shortDay(last.date)}`, change === null ? '—' : signed(change, unit)];
  return [
    ...(weight ? [row('Peso (media di 7 giorni)', { ...weight.first, value: weight.first.kg }, { ...weight.last, value: weight.last.kg }, weight.changeKg, 'kg')] : []),
    ...measures.map(({ label, first, last, changeCm }) => row(label, { ...first, value: first.cm }, { ...last, value: last.cm }, changeCm, 'cm')),
  ];
}

/** Il PDF del periodo (stringa binaria: vedi pdf.js). In cima quello che si legge in 30 secondi, poi le settimane, i giorni uno per riga e il dettaglio dei pasti. */
export function buildPdf(state, dates, now = new Date()) {
  const { profile, habits } = state;
  const journal = state.journal ?? {};
  const summary = exportSummary(state, dates, now.toLocaleDateString('sv-SE'));
  const { average, foodDays, shortDays, grouping, periods, exercise, water } = summary;
  const years = summary.start.slice(0, 4) !== summary.end.slice(0, 4);                       // a cavallo di due anni le date dicono l'anno
  const dateWith = options => { const format = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', ...(years && { year: 'numeric' }), ...options }); return date => format.format(parseKey(date)); };
  const shortDay = dateWith({}), weekDay = dateWith({ weekday: 'short' });
  const doc = new PdfDocument({ title: `Diario alimentare di ${profile.name}`, footer: `Fitkia · ${profile.name}` });

  doc.text(`Diario alimentare di ${profile.name}`, { size: 18, bold: true });
  doc.gap(2);
  doc.text(`${capitalize(describePeriod(dates))} · ${plural(dates.length, 'giorno', 'giorni')} con dati`, { size: 10, color: GREY });
  doc.text(`Creato con Fitkia il ${plainDate.format(now)}. I valori sono stime calcolate dagli alimenti registrati.`, { size: 8, color: [120, 120, 128] });
  doc.gap(12);

  doc.heading('In breve');
  doc.tiles(keyTiles(summary, summary.weight?.last.kg ?? profile.weightKg));
  doc.gap(5);
  doc.text([`Le medie contano i giorni interi con alimenti${foodDays > 0 ? `: ${foodDays}` : ', e in questo periodo non ce ne sono ancora'}.`,
    summary.todayExcluded ? 'Oggi è escluso perché è ancora in corso.' : '',
    shortDays.count > 0 ? `${plural(shortDays.count, 'giorno ha', 'giorni hanno')} meno di ${formatInt(shortDays.minKcal)} kcal: forse manca un pasto.` : '',
  ].filter(Boolean).join(' '), { size: 8.5, color: GREY });
  doc.gap(12);

  if (average) {
    doc.heading('Media al giorno');
    doc.table([{ label: '', width: 0.28 }, { label: 'Media', width: 0.22, align: 'right' }, { label: 'Obiettivo', width: 0.24, align: 'right' }, { label: 'Dato presente in', width: 0.26, align: 'right' }],
      averageRows(summary));
    doc.gap(12);
  }

  const body = bodyRows(summary, shortDay);
  if (body.length > 0) {
    doc.heading('Peso e misure');
    doc.table([{ label: '', width: 0.28 }, { label: 'Inizio', width: 0.26, align: 'right' }, { label: 'Fine', width: 0.26, align: 'right' }, { label: 'Differenza', width: 0.2, align: 'right' }], body);
    doc.gap(8);
  }
  if (exercise) {
    doc.text(`Attività: ${exercise.count} in ${plural(exercise.days, 'giorno', 'giorni')}, ${formatInt(exercise.kcal)} kcal in tutto. ${exercise.counted ? 'Si aggiungono' : 'Non si aggiungono'} all'obiettivo di kcal.`, { size: 9 });
  }
  if (water) doc.text(`Acqua: ${formatInt(water.ml)} ml al giorno in media, ${water.days === 1 ? 'nel giorno' : `nei ${water.days} giorni`} in cui è segnata.`, { size: 9 });
  if (exercise || water || body.length > 0) doc.gap(8);

  if (periods.length > 1) {
    const month = grouping === 'month';
    doc.heading(month ? 'Mese per mese' : 'Settimana per settimana');
    doc.table([
      { label: month ? 'Mese' : 'Settimana', width: 0.3 }, { label: 'Giorni', width: 0.1, align: 'right' }, { label: 'kcal', width: 0.12, align: 'right' }, { label: 'Prot. (g)', width: 0.11, align: 'right' },
      { label: 'Carb. (g)', width: 0.11, align: 'right' }, { label: 'Grassi (g)', width: 0.12, align: 'right' }, { label: 'Peso medio', width: 0.14, align: 'right' },
    ], periods.map(({ start, end, foodDays: count, average: mean, weightKg }) => [
      month ? capitalize(monthYear.format(parseKey(start))) : start === end ? shortDay(start) : `${shortDay(start)} – ${shortDay(end)}`,
      count > 0 ? String(count) : '—', ...['kcal', ...MACRO_KEYS].map(key => (mean?.[key] == null ? '—' : formatInt(mean[key]))), weightKg === null ? '—' : `${one.format(weightKg)} kg`]));
    doc.gap(14);
  }

  doc.heading('Giorno per giorno');
  let partial = false;
  const summaryRows = dates.map(date => {
    const day = state.logs[date] ?? emptyDay();
    const macros = dayMacroTotals(day);
    const macroCell = key => {
      const { value, knownCount, totalCount } = macros[key];
      if (knownCount === 0) return '—';
      if (knownCount === totalCount) return one.format(value);
      partial = true;
      return `${one.format(value)}*`;
    };
    const drunk = waterOn(habits, date), weight = weightOn(habits, date);
    return [capitalize(weekDay(date)), dayEntries(day).length > 0 ? formatInt(dayTotals(day).kcal) : '—', ...MACRO_KEYS.map(macroCell), drunk > 0 ? `${formatInt(drunk)} ml` : '—',
      weight !== null ? `${one.format(weight)} kg` : '—', moodLabel(journalOn(journal, date).mood) || '—'];
  });
  if (average) {
    summaryRows.push({ bold: true, cells: [`Media (${plural(foodDays, 'giorno', 'giorni')})`, formatInt(average.kcal), ...MACRO_KEYS.map(key => (average[key] === null ? '—' : formatInt(average[key]))), '', '', ''] });
  }
  doc.table([
    { label: 'Giorno', width: 0.2 }, { label: 'kcal', width: 0.1, align: 'right' }, { label: 'Prot. (g)', width: 0.1, align: 'right' },
    { label: 'Carb. (g)', width: 0.1, align: 'right' }, { label: 'Grassi (g)', width: 0.11, align: 'right' }, { label: 'Acqua', width: 0.11, align: 'right' },
    { label: 'Peso', width: 0.11, align: 'right' }, { label: 'Umore', width: 0.17 },
  ], summaryRows);
  if (partial) { doc.gap(4); doc.text('* Somma parziale: quel giorno una voce «Solo calorie» non dice il dato.', { size: 8, color: GREY }); }
  doc.gap(14);

  doc.heading('Dettaglio dei giorni', { keep: 70 });
  for (const date of dates) {
    const day = state.logs[date] ?? emptyDay();
    const { note, mood } = journalOn(journal, date);
    doc.gap(8);
    doc.ensure(60);                                                  // il titolo del giorno non resta da solo in fondo alla pagina
    doc.rule();
    doc.text(`${capitalize(longDate.format(parseKey(date)))}${dayEntries(day).length > 0 ? ` · ${formatInt(dayTotals(day).kcal)} kcal` : ''}`, { size: 11, bold: true });
    for (const meal of MEALS) {
      const entries = day[meal.id] ?? [];
      if (entries.length === 0) continue;
      doc.gap(2);
      doc.ensure(12 * Math.min(entries.length + 1, 4));             // il nome del pasto non resta da solo in fondo alla pagina
      doc.text(`${meal.label} · ${formatInt(sumEntries(entries).kcal)} kcal`, { size: 9.5, bold: true, x: 8 });
      for (const entry of entries) {
        doc.text(`${entry.name} — ${isQuickEntry(entry) ? '' : `${one.format(entry.grams)} ${unitOf(entry)} · `}${formatInt(entry.kcal)} kcal · P ${macroText(entry, 'protein')} · C ${macroText(entry, 'carbs')} · G ${macroText(entry, 'fat')}`,
          { size: 9, x: 18 });
      }
    }
    const measured = measuresOn(state.measures ?? [], date);
    const extras = [
      waterOn(habits, date) > 0 ? `Acqua ${formatInt(waterOn(habits, date))} ml` : '',
      weightOn(habits, date) !== null ? `Peso ${one.format(weightOn(habits, date))} kg` : '',
      ...MEASURES.filter(({ id }) => measured[id] !== undefined).map(({ id, label }) => `${label} ${one.format(measured[id])} cm`),
      ...exercisesOn(state.exercises, date).map(item => `Attività: ${item.name} ${formatInt(item.kcal)} kcal`),
      mood !== null ? `Umore: ${moodLabel(mood)}` : '',
    ].filter(Boolean);
    if (extras.length) { doc.gap(2); doc.text(extras.join(' · '), { size: 9, x: 8, color: [70, 70, 80] }); }
    if (note.trim()) { doc.gap(2); doc.text(`Note: ${note}`, { size: 9, x: 8, color: [70, 70, 80] }); }
  }
  return doc.toPdf();
}

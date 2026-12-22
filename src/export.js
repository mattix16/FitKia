// Esportazione del diario per il nutrizionista: CSV (per Excel) e PDF (da leggere). Logica PURA: riceve lo stato e restituisce il contenuto del file.
// Scaricare o condividere il file è compito della UI (ui/export.js). Nessuna rete: tutto si genera sul dispositivo.
import { MEALS, EXTENDED_NUTRIENTS, EXPORT_RANGES, MEASURES } from './config.js';
import { dayTotals, sumEntries, sumExtended, emptyDay, shiftDayKey, todayKey, isQuickEntry, unknownMacros } from './log.js';
import { effectiveKcal, roundTo } from './nutrition.js';
import { macroTargets } from './macroGoals.js';
import { journalOn, moodLabel } from './journal.js';
import { measuresOn } from './measures.js';
import { exercisesOn, burnedOn } from './exercise.js';
import { PdfDocument } from './pdf.js';
import { formatInt } from './numbers.js';
import { unitOf } from './units.js';

const parseKey = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const longDate = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
const plainDate = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
const one = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });
const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1);

const weightOn = (habits, date) => habits.weight.find(entry => entry.date === date)?.kg ?? null;
const waterOn = (habits, date) => habits.water[date] ?? 0;
const dayEntries = day => MEALS.flatMap(meal => day[meal.id] ?? []);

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

/** Una cella CSV: tra virgolette se contiene ; " o a capo. Un testo che inizia con = + - @ prende un apostrofo davanti, così Excel non lo esegue come formula
 *  (il nome di un alimento o una nota li scrive l'utente, o chi gli ha mandato un backup). */
export function csvCell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const CSV_COLUMNS = ['Data', 'Tipo', 'Pasto', 'Alimento', 'Quantità', 'Unità', 'kcal', 'Proteine (g)', 'Carboidrati (g)', 'Grassi (g)',
  ...EXTENDED_NUTRIENTS.map(n => `${n.label} (g)`), 'Acqua (ml)', 'Peso (kg)', 'Umore', 'Note',
  ...MEASURES.map(measure => `${measure.label} (cm)`), 'Attività (kcal)', 'Attività'];          // le colonne nuove si aggiungono in fondo: i fogli già fatti restano a posto

const extendedCells = source => EXTENDED_NUTRIENTS.map(({ key, decimals }) => csvNumber(source[key], decimals));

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
          csvNumber(entry.kcal, 0), ...['protein', 'carbs', 'fat'].map(key => (unknownMacros(entry).includes(key) ? '' : csvNumber(entry[key]))), ...extendedCells(entry), '', '', '', '', ...MEASURES.map(() => ''), '', '']);
      }
    }
    const totals = dayTotals(day);
    const extended = sumExtended(dayEntries(day));
    const { note, mood } = journalOn(state.journal ?? {}, date);
    const water = waterOn(state.habits, date);
    const measured = measuresOn(state.measures ?? [], date);
    const done = exercisesOn(state.exercises, date);
    rows.push([shownDate, 'Totale giorno', '', '', '', '', csvNumber(totals.kcal, 0), csvNumber(totals.protein), csvNumber(totals.carbs), csvNumber(totals.fat),
      ...EXTENDED_NUTRIENTS.map(({ key, decimals }) => (extended[key].knownCount > 0 ? csvNumber(extended[key].value, decimals) : '')),
      water > 0 ? String(water) : '', csvNumber(weightOn(state.habits, date)), moodLabel(mood), note, ...MEASURES.map(({ id }) => csvNumber(measured[id])),
      ...(done.length > 0 ? [csvNumber(burnedOn(state.exercises, date), 0), done.map(item => item.name).join(', ')] : ['', ''])]);
  }
  return `\ufeff${rows.map(row => row.map(csvCell).join(';')).join('\r\n')}\r\n`;
}

// ---------------------------------------------------------------- PDF

/** Un macro di una voce: «—» se «Solo calorie» non lo dice. */
const macroText = (entry, key) => (unknownMacros(entry).includes(key) ? '—' : one.format(entry[key]));

/** La media di kcal e macro sui giorni CON alimenti (un giorno senza nulla registrato non è un giorno a 0 kcal). null se non ce n'è nessuno. */
export function averageTotals(state, dates) {
  const days = dates.map(date => state.logs[date] ?? emptyDay()).filter(day => dayEntries(day).length > 0);
  if (days.length === 0) return null;
  const sum = sumEntries(days.map(dayTotals));
  return { count: days.length, kcal: sum.kcal / days.length, protein: sum.protein / days.length, carbs: sum.carbs / days.length, fat: sum.fat / days.length };
}

/** Il periodo a parole: "dal 7 novembre 2026 al 6 dicembre 2026" (o "il 6 dicembre 2026" se è un giorno solo). */
export function describePeriod(dates) {
  if (dates.length === 0) return 'nessun giorno';
  const [first, last] = [dates[0], dates.at(-1)];
  return first === last ? `il ${plainDate.format(parseKey(first))}` : `dal ${plainDate.format(parseKey(first))} al ${plainDate.format(parseKey(last))}`;
}

/** Il PDF del periodo (stringa binaria: vedi pdf.js). Riepilogo (un giorno per riga, con la media) e poi il dettaglio di ogni giorno con pasti e nota. */
export function buildPdf(state, dates, now = new Date()) {
  const { profile, habits } = state;
  const journal = state.journal ?? {};
  const goal = effectiveKcal(profile);
  const macros = macroTargets(profile, goal);
  const doc = new PdfDocument({ title: `Diario alimentare di ${profile.name}`, footer: `Fitkia · ${profile.name}` });

  doc.text(`Diario alimentare di ${profile.name}`, { size: 18, bold: true });
  doc.gap(2);
  doc.text(`${capitalize(describePeriod(dates))} · ${dates.length} ${dates.length === 1 ? 'giorno' : 'giorni'} con dati`, { size: 10, color: [90, 90, 100] });
  doc.text(`Obiettivo giornaliero: ${formatInt(goal)} kcal · Proteine ${macros.protein} g · Carboidrati ${macros.carbs} g · Grassi ${macros.fat} g`, { size: 10, color: [90, 90, 100] });
  doc.text(`Creato con Fitkia il ${plainDate.format(now)}. I valori sono stime calcolate dagli alimenti registrati.`, { size: 8, color: [120, 120, 128] });
  doc.gap(10);

  doc.text('Riepilogo', { size: 13, bold: true });
  doc.gap(2);
  const average = averageTotals(state, dates);
  const summaryRows = dates.map(date => {
    const totals = dayTotals(state.logs[date] ?? emptyDay());
    const hasFood = dayEntries(state.logs[date] ?? emptyDay()).length > 0;
    const water = waterOn(habits, date);
    const weight = weightOn(habits, date);
    return [capitalize(shortDate.format(parseKey(date))), hasFood ? formatInt(totals.kcal) : '—', hasFood ? one.format(totals.protein) : '—',
      hasFood ? one.format(totals.carbs) : '—', hasFood ? one.format(totals.fat) : '—', water > 0 ? `${formatInt(water)} ml` : '—',
      weight !== null ? `${one.format(weight)} kg` : '—', moodLabel(journalOn(journal, date).mood) || '—'];
  });
  if (average) {
    summaryRows.push({ bold: true, cells: [`Media (${average.count} ${average.count === 1 ? 'giorno' : 'giorni'})`, formatInt(Math.round(average.kcal)),
      one.format(average.protein), one.format(average.carbs), one.format(average.fat), '', '', ''] });
  }
  doc.table([
    { label: 'Giorno', width: 0.2 }, { label: 'kcal', width: 0.1, align: 'right' }, { label: 'Prot. (g)', width: 0.1, align: 'right' },
    { label: 'Carb. (g)', width: 0.1, align: 'right' }, { label: 'Grassi (g)', width: 0.11, align: 'right' }, { label: 'Acqua', width: 0.11, align: 'right' },
    { label: 'Peso', width: 0.11, align: 'right' }, { label: 'Umore', width: 0.17 },
  ], summaryRows);
  doc.gap(14);

  doc.text('Dettaglio dei giorni', { size: 13, bold: true });
  for (const date of dates) {
    const day = state.logs[date] ?? emptyDay();
    const { note, mood } = journalOn(journal, date);
    doc.gap(8);
    doc.ensure(60);                                                  // il titolo del giorno non resta da solo in fondo alla pagina
    doc.rule();
    doc.text(`${capitalize(longDate.format(parseKey(date)))} · ${formatInt(dayTotals(day).kcal)} kcal`, { size: 11, bold: true });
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

// Card «Esporta il diario» (Impostazioni): sceglie il periodo e crea il PDF o il CSV con export.js. Nel browser il file si scarica;
// nell'app Android si apre «Condividi» (la WebView non scarica file), come per il backup.
import { EXPORT_RANGES, DEFAULT_EXPORT_RANGE } from '../config.js';
import { exportDays, buildCsv, buildPdf, exportFileName, describePeriod } from '../export.js';
import { pdfToBytes } from '../pdf.js';
import { getState } from '../store.js';
import { isNativeApp, shareFile } from '../native.js';
import { fillChoices, setChoice, flashStatus } from './forms.js';

const $ = id => document.getElementById(id);

/** Fa scaricare dei byte come file (Blob + link temporaneo). Il revoke aspetta: Safari legge l'URL in modo asincrono. */
function download(filename, parts, type) {
  const url = URL.createObjectURL(new Blob(parts, { type }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const selectedRange = () => $('export-form').elements.exportRange.value || DEFAULT_EXPORT_RANGE;

/** "12 giorni con dati, dal 25 novembre 2026 al 6 dicembre 2026" (o l'invito a registrare qualcosa). */
export function describeExport(dates) {
  if (dates.length === 0) return 'Nessun dato in questo periodo.';
  return `${dates.length} ${dates.length === 1 ? 'giorno' : 'giorni'} con dati, ${describePeriod(dates)}.`;
}

/** Crea e consegna il file. `kind` = 'pdf' | 'csv'. */
async function exportAs(kind) {
  const state = getState();
  const dates = exportDays(state, selectedRange());
  const status = $('export-status');
  if (dates.length === 0) return flashStatus(status, 'Nessun dato da esportare in questo periodo.', 4000);
  const name = exportFileName(kind);
  try {
    if (kind === 'pdf') {
      const pdf = buildPdf(state, dates);
      if (isNativeApp()) {
        if (await shareFile(name, btoa(pdf), { base64: true, dialogTitle: 'Invia il diario' }) === 'canceled') return;
      } else {
        download(name, [pdfToBytes(pdf)], 'application/pdf');
      }
    } else {
      const csv = buildCsv(state, dates);
      if (isNativeApp()) {
        if (await shareFile(name, csv, { dialogTitle: 'Invia il diario' }) === 'canceled') return;
      } else {
        download(name, [csv], 'text/csv;charset=utf-8');
      }
    }
    flashStatus(status, isNativeApp() ? `Diario condiviso: ${name}` : `Diario scaricato: ${name}`, 4000);
  } catch {
    flashStatus(status, 'Non sono riuscito a creare il file. Riprova.', 4000);
  }
}

export function mountExport() {
  fillChoices($('export-range'), 'exportRange', EXPORT_RANGES, DEFAULT_EXPORT_RANGE, 'segmented');
  $('export-form').addEventListener('submit', event => event.preventDefault());
  $('export-form').addEventListener('change', () => renderExport(getState()));
  $('export-pdf').addEventListener('click', () => exportAs('pdf'));
  $('export-csv').addEventListener('click', () => exportAs('csv'));
}

export function renderExport(state) {
  if (!$('export-form').elements.exportRange.value) setChoice($('export-form'), 'exportRange', DEFAULT_EXPORT_RANGE);
  $('export-summary').textContent = describeExport(exportDays(state, selectedRange()));
}

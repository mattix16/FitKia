// La finestra «Segnala un errore» (un alimento del dizionario, dal foglio alimenti): mostra il testo di foodReport.js, lo copia negli appunti e dice dove incollarlo.
// Non invia nulla: niente server, niente moduli. Le pagine del progetto e di Open Food Facts si aprono solo toccando il loro link.
import { PROJECT_ISSUES_URL } from '../config.js';
import { foodReport } from '../foodReport.js';
import { flashStatus } from './forms.js';
import { openSheet } from './sheetStack.js';

const $ = id => document.getElementById(id);

/** Copia negli appunti. Senza l'API degli appunti (pagina aperta in http dalla rete di casa, WebView vecchie) si prova con il comando di sempre; se non basta resta il testo selezionato. */
async function copyText() {
  const field = $('report-text');
  let copied = false;
  try {
    await navigator.clipboard.writeText(field.value);
    copied = true;
  } catch {
    field.focus();
    field.select();
    copied = document.execCommand?.('copy') === true;
  }
  flashStatus($('report-status'), copied ? 'Testo copiato ✓' : 'Il testo è selezionato: tienilo premuto e scegli «Copia».', 6000);
}

/** Apre la finestra per questo alimento. Un alimento tuo non ha niente da segnalare (foodReport torna null): non si apre. */
export function openFoodReport(food) {
  const report = foodReport(food);
  if (!report) return;
  $('report-text').value = report.text;
  $('report-status').textContent = '';
  $('report-off').classList.toggle('hidden', !report.productUrl);
  if (report.productUrl) $('report-off-link').href = report.productUrl;
  openSheet($('report-dialog'));
  $('report-copy').focus();
}

export function mountFoodReport() {
  $('report-issues').href = PROJECT_ISSUES_URL;
  $('report-copy').addEventListener('click', copyText);
}

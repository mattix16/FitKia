// Pagina Impostazioni. Come foodPanel: mount (eventi, UNA volta) e render (aggiorna la vista, tante volte).
import { forgetProgressPhotos } from './progressPhotos.js';
import { renderStorageInfo } from './storageInfo.js';
import { GOAL_OPTIONS, ACTIVITY_OPTIONS, SEX_OPTIONS, BACKUP, RATE_OPTIONS, DEFAULT_RATE, NUTRIENT_GOALS, EXTENDED_NUTRIENTS, ADAPTIVE_TDEE, LIMITS } from '../config.js';
import { dailyEnergyDelta, effectiveWeeklyRateKg, effectiveKcal, computedKcal, manualKcalOf, calculateBmr, formulaTdee, adaptiveKcal } from '../nutrition.js';
import { estimateTdee, minDayKcal } from '../adaptiveTdee.js';
import { todayKey } from '../log.js';
import { normalizeNutrientGoals, referenceGrams } from '../nutrientGoals.js';
import { validateGoalSettings, validateProfile, validateBackup, validateNutrientGoals } from '../validation.js';
import { buildBackup, serializeBackup, backupFileName, describeBackup } from '../backup.js';
import { getState, updateProfile, savePersonalData, resetAll, restoreAll, markBackupDone, setAdaptiveTdeeOn, setExerciseToGoal, photosReady } from '../store.js';
import { fillChoices, setChoice, showFieldErrors, watchFieldErrors, flashStatus, escapeHtml as esc } from './forms.js';
import { formatInput } from '../numbers.js';
import { describeTargets, formatInt, formatRate, formatNutrientGrams } from './format.js';
import { isNativeApp, shareTextFile, removeBackupCopies } from '../native.js';
import { mountAppearance, renderAppearance } from './appearance.js';
import { mountExport, renderExport } from './export.js';
import { mountAutoBackup, renderAutoBackup } from './autoBackup.js';
import { mountManualKcal, renderManualKcal } from './manualKcal.js';
import { mountMacroGoals, renderMacroGoals } from './macroGoals.js';
import { manualKcalWarning } from '../targets.js';
import { showUndo, showMessage } from './toast.js';
import { openSheet, goFromSheet } from './sheetStack.js';

const $ = id => document.getElementById(id);
const PERSONAL_FIELDS = ['name', 'age', 'weightKg', 'heightCm', 'sex'];
const exportedAtFmt = new Intl.DateTimeFormat('it-IT', { dateStyle: 'long', timeStyle: 'short' });
const lastBackupFmt = new Intl.DateTimeFormat('it-IT', { dateStyle: 'long' });

/** Fa scaricare un oggetto come file .json (Blob + link temporaneo). Il revoke aspetta: Safari legge l'URL in modo asincrono. */
function downloadJson(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Il testo di conferma dopo un backup: nel browser il file si scarica; nell'app Android si condivide (menu "Condividi"). */
export const backupDoneMessage = name => `${isNativeApp() ? 'Backup condiviso' : 'Backup scaricato'}: ${name}${getState().photos.labelsUnreachable ? ' · senza le foto delle etichette' : ''}`;
export const BACKUP_FAILED_MESSAGE = 'Non sono riuscito a creare il backup. Riprova.';

/** Crea il backup e ricorda quando (meta.lastBackupAt: il promemoria si basa su questa data).
 *  Nel browser lo scarica; nell'app Android apre il menu "Condividi", perché la WebView non scarica file.
 *  Restituisce il nome del file, oppure null se l'utente ha chiuso il menu senza scegliere: allora NESSUN backup è stato fatto e la data
 *  dell'ultimo backup non cambia. Se la creazione fallisce lancia un errore (chi chiama mostra BACKUP_FAILED_MESSAGE).
 *  La usano anche gli avvisi (ui/notices.js): funziona anche se il salvataggio su disco non riesce, perché esporta lo stato in memoria. */
export async function exportBackup() {
  const name = backupFileName();
  await photosReady();                                   // le foto delle etichette arrivano da IndexedDB un attimo dopo l'avvio
  const text = serializeBackup(buildBackup(getState()));
  if (isNativeApp()) {
    if (await shareTextFile(name, text) === 'canceled') return null;
  } else {
    downloadJson(name, text);
  }
  markBackupDone();
  return name;
}

/** Legge un File come testo con FileReader (Promise). Rifiuta se la lettura fallisce. */
function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(String(reader.result)));
    reader.addEventListener('error', () => reject(reader.error));
    reader.readAsText(file, 'utf-8');
  });
}

/** Errori di import: un elenco leggibile (i messaggi sono nostri, ma passano comunque da escapeHtml). */
function showImportErrors(errors) {
  const messages = Object.values(errors);
  $('import-error').innerHTML = messages.length === 0 ? ''
    : `<p class="font-semibold">Backup non importato: nessun dato è stato modificato.</p>
       <ul class="mt-1 list-disc pl-5">${messages.map(m => `<li>${esc(m)}</li>`).join('')}</ul>`;
}

/** Il ritmo si sceglie solo se si dimagrisce o si ingrassa; sotto le schede dice quanto è (kg a settimana) e quante kcal al giorno
 *  (es. "0,5 kg a settimana: circa −550 kcal al giorno rispetto al tuo fabbisogno."). */
function showRateField() {
  const form = $('goal-form');
  const goal = form.elements.goal.value;
  const rate = Number(form.elements.weeklyRateKg.value);
  const chosen = RATE_OPTIONS.find(option => option.id === rate);
  $('rate-field').classList.toggle('hidden', goal === 'maintain');
  $('rate-hint').textContent = goal !== 'maintain' && chosen
    ? `${chosen.hint}: circa ${goal === 'lose' ? '−' : '+'}${formatInt(dailyEnergyDelta(rate))} kcal al giorno rispetto al tuo fabbisogno.` : '';
}

const labelOf = key => EXTENDED_NUTRIENTS.find(nutrient => nutrient.key === key).label;

/** Le righe del modulo «Obiettivi dei nutrienti» (testo HTML: si prova senza DOM). Una casella «Segui» e un campo dei grammi per nutriente; il segnaposto del campo è il valore
 *  consigliato, che renderSettings aggiorna (saturi e zuccheri dipendono dall'obiettivo di kcal). Solo testi nostri. */
export function nutrientGoalFieldsMarkup() {
  return NUTRIENT_GOALS.map(({ key, reference }) => {
    const label = labelOf(key);
    return `<div class="flex flex-col gap-1">
      <div class="flex items-center gap-3">
        <label class="flex min-h-11 flex-1 items-center gap-3">
          <input type="checkbox" name="${key}On" class="h-5 w-5 shrink-0 accent-action">
          <span class="text-sm font-medium">${label}</span>
        </label>
        <input name="${key}" type="text" inputmode="decimal" autocomplete="off" aria-label="${label}, grammi al giorno" aria-describedby="${key}-reference"
          class="field-input !w-24 text-right tabular-nums">
        <span aria-hidden="true" class="w-3 text-sm text-muted">g</span>
      </div>
      <p id="${key}-reference" class="text-xs text-muted">Consigliato: ${reference}<span data-reference-for="${key}"></span>.</p>
      <p data-error-for="${key}" role="alert" class="text-sm text-danger empty:hidden"></p>
    </div>`;
  }).join('');
}

/** Riallinea il modulo dei nutrienti al profilo: caselle, grammi scritti e valori consigliati (in grammi, per l'obiettivo di kcal di adesso). */
function renderNutrientGoals(profile) {
  const form = $('nutrient-goals-form');
  const choices = normalizeNutrientGoals(profile.nutrientGoals);
  const kcalGoal = effectiveKcal(profile);
  for (const spec of NUTRIENT_GOALS) {
    const choice = choices[spec.key];
    const grams = referenceGrams(spec, kcalGoal);
    form.elements[`${spec.key}On`].checked = choice !== 'off';
    form.elements[spec.key].value = typeof choice === 'number' ? formatInput(choice) : '';
    form.elements[spec.key].placeholder = formatNutrientGrams(grams);
    form.elements[spec.key].disabled = choice === 'off';
    form.querySelector(`[data-reference-for="${spec.key}"]`).textContent = spec.grams === undefined ? `, cioè ${formatNutrientGrams(grams)} g per ${formatInt(kcalGoal)} kcal` : '';
  }
  showFieldErrors(form, {});
}

const shortDayFmt = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long' });

/** Il testo sotto «Fabbisogno adattivo» (solo testo nostro e numeri: si prova senza DOM). `estimate` = estimateTdee di oggi. */
export function adaptiveTdeeText(profile, estimate) {
  const formula = formatInt(Math.round(formulaTdee(profile)));
  const used = adaptiveKcal(profile);
  const on = profile.adaptiveTdee?.on === true;
  const missing = () => {
    const parts = [];
    if (estimate.loggedDays < ADAPTIVE_TDEE.minLoggedDays) parts.push(`${estimate.loggedDays} giorni registrati su ${ADAPTIVE_TDEE.minLoggedDays}`);
    if (estimate.weighIns < ADAPTIVE_TDEE.minWeighIns || estimate.spanDays < ADAPTIVE_TDEE.minSpanDays) {
      parts.push(`${estimate.weighIns} ${estimate.weighIns === 1 ? 'pesata' : 'pesate'} (ne servono ${ADAPTIVE_TDEE.minWeighIns} in almeno 2 settimane)`);
    }
    return parts.join(' e ');
  };
  // I giorni lasciati a metà si dicono solo quando mancano giorni: è il motivo per cui il conto non torna con quello che si ricorda.
  const skipped = estimate.partialDays ?? 0;
  const partial = skipped > 0 && estimate.loggedDays < ADAPTIVE_TDEE.minLoggedDays
    ? ` ${skipped} ${skipped === 1 ? 'giorno' : 'giorni'} sotto ${formatInt(minDayKcal(calculateBmr(profile)))} kcal non ${skipped === 1 ? 'conta' : 'contano'}: di solito manca un pasto.` : '';
  if (on && used !== null) {
    const date = profile.adaptiveTdee.updatedAt ? shortDayFmt.format(new Date(`${profile.adaptiveTdee.updatedAt}T12:00:00`)) : null;
    const day = date ? ` · aggiornato ${/^(8|11) /.test(date) ? 'l\'' : 'il '}${date}` : '';   // «l'8 dicembre», «l'11 dicembre»
    return `Il tuo fabbisogno reale: ${formatInt(used)} kcal al giorno (la formula dice ${formula})${day}.`;
  }
  if (estimate.status === 'unreliable') {
    return `Nelle ultime 3 settimane il diario sembra incompleto (verrebbero ${formatInt(estimate.kcal)} kcal): ${on ? 'resto sulla formula' : 'la formula dice'} ${formula} kcal.`;
  }
  if (on) return `Per ora uso la formula: ${formula} kcal al giorno. Negli ultimi 21 giorni: ${missing()}.${partial}`;
  if (estimate.status === 'ok') return `Dal tuo diario risulta circa ${formatInt(estimate.kcal)} kcal al giorno (la formula dice ${formula}). Attivalo per usarlo.`;
  return '';
}

/** Quanto resta il tasto «Annulla» dopo un ripristino: più dei 5 secondi di un alimento, perché si legge il riassunto prima di capire. */
const RESTORE_UNDO_MS = 15_000;
let pendingRestore = null;   // il backup controllato in attesa della conferma

/** Controlla il testo di un backup (da un file scelto o dalla cartella del backup automatico) e, se va bene, chiede conferma mostrando cosa contiene.
 *  Se non va bene mostra gli errori e non tocca nulla. */
export function askRestore(text) {
  const { ok, errors, value } = validateBackup(text);
  showImportErrors(errors);
  if (!ok) return;
  pendingRestore = value;
  $('import-date').textContent = value.exportedAt ? `Backup del ${exportedAtFmt.format(new Date(value.exportedAt))}` : '';
  $('import-summary').textContent = describeBackup(value); // textContent: il nome nel file non diventa mai HTML
  openSheet($('import-dialog'));
}

export function mountSettings() {
  mountAppearance();
  mountExport();
  mountManualKcal($('settings-manual-kcal'));
  mountMacroGoals();
  // --- obiettivi dei nutrienti: righe disegnate una volta; la casella «Segui» accende o spegne il campo dei grammi
  const nutrientForm = $('nutrient-goals-form');
  $('nutrient-goals-fields').innerHTML = nutrientGoalFieldsMarkup();
  nutrientForm.addEventListener('change', event => {
    const name = event.target.name ?? '';
    if (!name.endsWith('On')) return;
    const field = nutrientForm.elements[name.slice(0, -2)];
    field.disabled = !event.target.checked;
    if (event.target.checked) field.focus();
  });
  nutrientForm.addEventListener('submit', event => {
    event.preventDefault();
    const { ok, errors, value } = validateNutrientGoals(Object.fromEntries(new FormData(nutrientForm)));
    showFieldErrors(nutrientForm, errors);
    if (!ok) return;
    updateProfile({ nutrientGoals: value });
    flashStatus($('nutrient-goals-status'), 'Salvato ✓');
  });

  // --- obiettivo, attività, peso obiettivo e ritmo: schede (radio veri) disegnate qui una volta sola; renderSettings sceglie quella salvata
  const goalForm = $('goal-form');
  fillChoices($('settings-goal'), 'goal', GOAL_OPTIONS, undefined);
  fillChoices($('settings-activity'), 'activity', ACTIVITY_OPTIONS, undefined);
  fillChoices($('settings-rate'), 'weeklyRateKg', RATE_OPTIONS, undefined, 'segmented');
  fillChoices($('settings-sex'), 'sex', SEX_OPTIONS, undefined, 'segmented');
  goalForm.addEventListener('submit', event => {
    event.preventDefault();
    // Con il peso attuale si controlla che l'obiettivo stia dalla parte giusta (sotto per dimagrire, sopra per ingrassare).
    const { ok, errors, value } = validateGoalSettings(Object.fromEntries(new FormData(goalForm)), { weightKg: getState().profile.weightKg });
    $('goal-error').textContent = Object.values(errors)[0] ?? '';
    if (!ok) return;
    updateProfile(value);                                  // lo store salva e notifica: la dashboard si ricalcola da sola
    flashStatus($('goal-status'), 'Salvato ✓');
  });
  // Un solo gestore sul form: il "change" di un radio sale fino a lì (un gruppo di radio non si ascolta radio per radio).
  goalForm.addEventListener('change', event => {
    if (event.target.name === 'goal') {                    // cambiando obiettivo, il ritmo torna a quello proposto per il nuovo obiettivo
      const proposed = DEFAULT_RATE[goalForm.elements.goal.value];
      if (proposed) setChoice(goalForm, 'weeklyRateKg', proposed);
    }
    if (event.target.name === 'goal' || event.target.name === 'weeklyRateKg') showRateField();
    // Anteprima: cosa risulterebbe con le scelte attuali, SENZA salvare.
    const { ok, value } = validateGoalSettings(Object.fromEntries(new FormData(goalForm)));
    if (!ok) { $('goal-preview').textContent = ''; return; }
    const profile = { ...getState().profile, ...value };
    if (manualKcalOf(profile) !== null) {                  // con un obiettivo scritto a mano cambia solo il valore calcolato
      $('goal-preview').textContent = `Con queste scelte il valore calcolato è ${formatInt(computedKcal(profile))} kcal. Il tuo obiettivo resta ${formatInt(manualKcalOf(profile))}.`;
      return;
    }
    const pace = value.goal === 'maintain' ? '' : ` · circa ${formatRate(effectiveWeeklyRateKg(profile))} kg a settimana`;
    $('goal-preview').textContent = `Con queste scelte: ${describeTargets(profile)}${pace}`;
  });

  // --- fabbisogno adattivo: si accende subito (e, se ci sono i dati, si calcola subito)
  $('exercise-to-goal').addEventListener('change', event => setExerciseToGoal(event.target.checked));
  $('adaptive-tdee-on').addEventListener('change', event => {
    const hadManual = manualKcalOf(getState().profile) !== null;
    setAdaptiveTdeeOn(event.target.checked);
    if (event.target.checked && hadManual) flashStatus($('adaptive-tdee-notice'), 'Ho tolto il tuo obiettivo: ora conta il fabbisogno adattivo.', 6000);
  });

  // --- dati personali: validati con le STESSE regole dell'onboarding
  const personalForm = $('personal-form');
  personalForm.elements.name.maxLength = LIMITS.profileName.max;
  watchFieldErrors(personalForm, raw => validateProfile({ ...getState().profile, ...raw }));   // l'errore di un campo sparisce appena è valido
  personalForm.addEventListener('submit', event => {
    event.preventDefault();
    const merged = { ...getState().profile, ...Object.fromEntries(new FormData(personalForm)) }; // goal/activity restano quelli salvati
    const { ok, errors, value } = validateProfile(merged);
    showFieldErrors(personalForm, errors);
    if (!ok) return;
    const weightLogged = savePersonalData(value);          // i target si ricalcolano; se il peso è cambiato registra anche la pesata
    const warning = manualKcalWarning(getState().profile);  // solo se il nuovo metabolismo basale ha superato l'obiettivo scritto a mano
    flashStatus($('personal-status'), [weightLogged ? 'Salvato ✓ · peso registrato nel diario' : 'Salvato ✓', warning].filter(Boolean).join('. '), warning ? 8000 : 2500);
  });

  // --- import: FileReader -> validateBackup (Result Pattern) -> conferma -> restoreAll SOLO se ok === true
  $('import-button').addEventListener('click', () => { showImportErrors({}); $('import-file').click(); });
  $('import-file').addEventListener('change', async event => {
    const file = event.target.files[0];
    event.target.value = '';                               // così si può scegliere di nuovo lo stesso file
    if (!file) return;
    if (file.size > BACKUP.maxBytes) return showImportErrors({ file: 'Il file è troppo grande per essere un backup di Fitkia.' });

    let text;
    try { text = await readFileAsText(file); } catch { return showImportErrors({ file: 'Impossibile leggere il file. Riprova.' }); }
    askRestore(text);
  });
  $('import-dialog').addEventListener('close', () => { pendingRestore = null; });   // anche con Esc
  $('import-cancel').addEventListener('click', () => $('import-dialog').close());
  $('import-confirm').addEventListener('click', async () => {
    const chosen = pendingRestore;
    pendingRestore = null;                                 // un secondo tocco mentre si aspetta non ripristina due volte
    if (!chosen) return;
    await photosReady();                                   // appena aperta l'app le foto delle etichette possono non essere ancora lette: «Annulla» le perderebbe
    // Copia di sicurezza dei dati di adesso, in memoria: «Annulla» li rimette com'erano (chi ha scelto per sbaglio un backup vecchio non perde nulla).
    const before = buildBackup(getState());
    restoreAll(chosen);                            // un solo setState: un solo salvataggio e un solo render
    $('import-dialog').close();
    showUndo($('import-status'), 'Dati ripristinati ✓', () => {
      restoreAll(before);
      flashStatus($('import-status'), 'Ripristino annullato: i dati sono tornati com\'erano.', 4000);
    }, RESTORE_UNDO_MS);
  });
  mountAutoBackup(askRestore);                             // backup automatico settimanale (app Android): i suoi file si ripristinano con la stessa conferma

  // --- export e cancellazione
  $('export-button').addEventListener('click', async () => {
    try {
      const name = await exportBackup();
      if (name) flashStatus($('import-status'), backupDoneMessage(name), 4000);
    } catch {
      flashStatus($('import-status'), BACKUP_FAILED_MESSAGE, 4000);
    }
  });
  $('delete-button').addEventListener('click', () => openSheet($('delete-dialog')));

  // --- informativa sulla privacy: privacy.html (la stessa pagina pubblicata per il Play Store) in una finestra, così «indietro» la chiude
  $('privacy-button').addEventListener('click', () => {
    const frame = $('privacy-frame');
    if (!frame.getAttribute('src')) frame.setAttribute('src', 'privacy.html');   // caricata solo la prima volta che serve
    openSheet($('privacy-dialog'));
  });
  $('privacy-close').addEventListener('click', () => $('privacy-dialog').close());
  $('delete-cancel').addEventListener('click', () => $('delete-dialog').close());
  $('delete-confirm').addEventListener('click', () => {
    forgetProgressPhotos();
    resetAll().then(ok => { if (!ok) showMessage($('app-toast'), 'Dati eliminati. L\'archivio delle foto ora non risponde: se ce ne sono, si cancellano alla prossima apertura.', 8000); });   // anche le foto (etichette e progressi) in IndexedDB
    removeBackupCopies();                                  // in Android anche le copie dei backup rimaste nella cache (best effort, in background)
    goFromSheet('');                                       // chiude la conferma e torna alla home (e quindi all'onboarding)
  });
}

/** Riallinea i form ai valori salvati. */
export function renderSettings(state) {
  renderStorageInfo(state);
  const { profile } = state;
  $('last-backup').textContent = state.meta.lastBackupAt
    ? `Ultimo backup: ${lastBackupFmt.format(new Date(state.meta.lastBackupAt))}`
    : 'Non hai ancora scaricato un backup.';
  setChoice($('goal-form'), 'goal', profile.goal);
  setChoice($('goal-form'), 'activity', profile.activity);
  setChoice($('goal-form'), 'weeklyRateKg', profile.weeklyRateKg);
  $('goal-form').elements.targetWeightKg.value = formatInput(profile.targetWeightKg);
  showRateField();
  $('goal-current').textContent = describeTargets(profile);
  renderManualKcal($('settings-manual-kcal'), profile);
  renderMacroGoals(profile);
  $('exercise-to-goal').checked = profile.exerciseToGoal === true;
  $('exercise-to-goal-paused').textContent = profile.exerciseToGoal === true && profile.adaptiveTdee?.on === true
    ? 'In pausa: con il fabbisogno adattivo le kcal delle attività sono già nel conto, sommarle le conterebbe due volte.' : '';
  $('adaptive-tdee-on').checked = profile.adaptiveTdee?.on === true;
  $('adaptive-tdee-status').textContent = adaptiveTdeeText(profile,
    estimateTdee({ logs: state.logs, weights: state.habits.weight, today: todayKey(), bmr: calculateBmr(profile) }));
  $('goal-preview').textContent = '';
  PERSONAL_FIELDS.forEach(field => { $('personal-form').elements[field].value = typeof profile[field] === 'number' ? formatInput(profile[field]) : profile[field]; });
  renderAppearance(state);
  renderExport(state);
  renderAutoBackup(state);
  renderNutrientGoals(profile);
}

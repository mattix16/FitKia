// Pagina Impostazioni. Come foodPanel: mount (eventi, UNA volta) e render (aggiorna la vista, tante volte).
import { forgetProgressPhotos } from './progressPhotos.js';
import { renderStorageInfo } from './storageInfo.js';
import { APP_VERSION, GOAL_OPTIONS, ACTIVITY_OPTIONS, SEX_OPTIONS, RATE_OPTIONS, DEFAULT_RATE, NUTRIENT_GOALS, EXTENDED_NUTRIENTS, ADAPTIVE_TDEE, LIMITS } from '../config.js';
import { dailyEnergyDelta, effectiveWeeklyRateKg, effectiveKcal, computedKcal, manualKcalOf, calculateBmr, formulaTdee, adaptiveKcal } from '../nutrition.js';
import { estimateTdee, minDayKcal } from '../adaptiveTdee.js';
import { todayKey } from '../log.js';
import { normalizeNutrientGoals, referenceGrams } from '../nutrientGoals.js';
import { validateGoalSettings, validateProfile, validateNutrientGoals } from '../validation.js';
import { buildBackup, serializeBackup, backupFileName } from '../backup.js';
import { getState, updateProfile, savePersonalData, resetAll, markBackupDone, setAdaptiveTdeeOn, setExerciseToGoal, photosReady } from '../store.js';
import { fillChoices, fillWhenChanged, setChoice, showFieldErrors, watchFieldErrors, flashStatus } from './forms.js';
import { exercisePausedText } from './exercise.js';
import { formatInput } from '../numbers.js';
import { describeTargets, formatInt, formatRate, formatNutrientGrams, keepUnits } from './format.js';
import { isNativeApp, shareTextFile, removeBackupCopies } from '../native.js';
import { applyAppearance, mountAppearance, renderAppearance } from './appearance.js';
import { mountExport, renderExport } from './export.js';
import { mountAutoBackup, renderAutoBackup } from './autoBackup.js';
import { askRestore, mountRestore, mountRestoreButton } from './restore.js';
import { mountManualKcal, renderManualKcal } from './manualKcal.js';
import { mountMacroGoals, renderMacroGoals } from './macroGoals.js';
import { manualKcalWarning } from '../targets.js';
import { showMessage } from './toast.js';
import { openSheet, goFromSheet } from './sheetStack.js';

const $ = id => document.getElementById(id);
const PERSONAL_FIELDS = ['name', 'age', 'weightKg', 'heightCm', 'sex'];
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

/** Il ritmo si sceglie solo se si dimagrisce o si ingrassa; sotto le schede dice quanto è (kg a settimana) e quante kcal al giorno
 *  (es. "0,5 kg a settimana: circa −550 kcal al giorno rispetto al tuo fabbisogno."). */
function showRateField() {
  const form = $('goal-form');
  const goal = form.elements.goal.value;
  const rate = Number(form.elements.weeklyRateKg.value);
  const chosen = RATE_OPTIONS.find(option => option.id === rate);
  $('rate-field').classList.toggle('hidden', goal === 'maintain');
  $('rate-hint').textContent = goal !== 'maintain' && chosen
    ? keepUnits(`${chosen.hint}: circa ${goal === 'lose' ? '−' : '+'}${formatInt(dailyEnergyDelta(rate))} kcal al giorno rispetto al tuo fabbisogno.`) : '';
}

const labelOf = key => EXTENDED_NUTRIENTS.find(nutrient => nutrient.key === key).label;

/** Le righe del modulo «Obiettivi dei nutrienti» (testo HTML: si prova senza DOM). Un interruttore «Segui» e un campo dei grammi per nutriente; il segnaposto del campo è il valore
 *  consigliato, che renderSettings aggiorna (saturi e zuccheri dipendono dall'obiettivo di kcal). Solo testi nostri. */
export function nutrientGoalFieldsMarkup() {
  return NUTRIENT_GOALS.map(({ key, reference }) => {
    const label = labelOf(key);
    return `<div class="flex flex-col gap-1">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label class="flex min-h-11 min-w-0 flex-[1_1_8rem] items-center gap-3">
          <input type="checkbox" name="${key}On" class="switch">
          <span class="min-w-0 text-sm font-medium">${label}</span>
        </label>
        <span class="ml-auto flex items-center gap-3">
          <input name="${key}" type="text" inputmode="decimal" autocomplete="off" aria-label="${label}, grammi al giorno" aria-describedby="${key}-reference"
            class="field-input !w-20 text-right tabular-nums">
          <span aria-hidden="true" class="w-3 text-sm text-muted">g</span></span>
      </div>
      <p id="${key}-reference" class="text-xs text-muted">Consigliato: ${reference}<span data-reference-for="${key}"></span>.</p>
      <p data-error-for="${key}" role="alert" class="text-sm text-danger empty:hidden"></p>
    </div>`;
  }).join('');
}

/** Riallinea il modulo dei nutrienti al profilo: interruttori e grammi scritti (`again`: vedi fillWhenChanged), e i valori consigliati (in grammi, per l'obiettivo di kcal di adesso). */
function renderNutrientGoals(profile, again) {
  const form = $('nutrient-goals-form');
  const choices = normalizeNutrientGoals(profile.nutrientGoals);
  const kcalGoal = effectiveKcal(profile);
  for (const spec of NUTRIENT_GOALS) {
    const grams = referenceGrams(spec, kcalGoal);
    form.elements[spec.key].placeholder = formatNutrientGrams(grams);
    form.querySelector(`[data-reference-for="${spec.key}"]`).textContent = spec.grams === undefined ? keepUnits(`, cioè ${formatNutrientGrams(grams)} g per ${formatInt(kcalGoal)} kcal`) : '';
  }
  fillWhenChanged(form, choices, () => {
    for (const { key } of NUTRIENT_GOALS) {
      form.elements[`${key}On`].checked = choices[key] !== 'off';
      form.elements[key].value = typeof choices[key] === 'number' ? formatInput(choices[key]) : '';
      form.elements[key].disabled = choices[key] === 'off';
    }
    showFieldErrors(form, {});
  }, again);
}

/** Anteprima: cosa risulterebbe con le scelte del modulo «Obiettivo e attività», SENZA salvare. */
function showGoalPreview() {
  const { ok, value } = validateGoalSettings(Object.fromEntries(new FormData($('goal-form'))));
  if (!ok) { $('goal-preview').textContent = ''; return; }
  const profile = { ...getState().profile, ...value };
  if (manualKcalOf(profile) !== null) {                    // con un obiettivo scritto a mano cambia solo il valore calcolato
    $('goal-preview').textContent = keepUnits(`Con queste scelte il valore calcolato è ${formatInt(computedKcal(profile))} kcal. Il tuo obiettivo resta ${formatInt(manualKcalOf(profile))}.`);
    return;
  }
  const pace = value.goal === 'maintain' ? '' : ` · circa ${formatRate(effectiveWeeklyRateKg(profile))} kg a settimana`;
  $('goal-preview').textContent = keepUnits(`Con queste scelte: ${describeTargets(profile)}${pace}`);
}

/** Riallinea il modulo «Obiettivo e attività» al profilo. Se invece ci si sta scrivendo, resta com'è e si rifà solo l'anteprima: un interruttore lì accanto può averla cambiata. */
function renderGoalForm({ goal, activity, weeklyRateKg, targetWeightKg }, again) {
  const form = $('goal-form');
  const filled = fillWhenChanged(form, [goal, activity, weeklyRateKg, targetWeightKg], () => {
    setChoice(form, 'goal', goal);
    setChoice(form, 'activity', activity);
    setChoice(form, 'weeklyRateKg', weeklyRateKg);
    form.elements.targetWeightKg.value = formatInput(targetWeightKg);
    $('goal-preview').textContent = '';
  }, again);
  if (!filled && $('goal-preview').textContent !== '') showGoalPreview();
  showRateField();
}

/** Riallinea il modulo «Dati personali» al profilo. */
const renderPersonalForm = (profile, again) => fillWhenChanged($('personal-form'), PERSONAL_FIELDS.map(field => profile[field]), () => {
  PERSONAL_FIELDS.forEach(field => { $('personal-form').elements[field].value = typeof profile[field] === 'number' ? formatInput(profile[field]) : profile[field]; });
}, again);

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

export function mountSettings() {
  $('app-version').textContent = `Fitkia ${APP_VERSION}`;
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
    renderNutrientGoals(getState().profile, true);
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
    $('goal-error').textContent = keepUnits(Object.values(errors)[0] ?? '');
    if (!ok) return;
    updateProfile(value);                                  // lo store salva e notifica: la dashboard si ricalcola da sola
    renderGoalForm(getState().profile, true);
    flashStatus($('goal-status'), 'Salvato ✓');
  });
  // Un solo gestore sul form: l'evento di un radio sale fino a lì (un gruppo di radio non si ascolta radio per radio). «input» e non «change», che per un campo di testo arriva solo
  // quando se ne esce: l'anteprima comparirebbe mentre si tocca «Salva», e spostandolo farebbe perdere il tocco.
  goalForm.addEventListener('input', event => {
    if (event.target.name === 'goal') {                    // cambiando obiettivo, il ritmo torna a quello proposto per il nuovo obiettivo
      const proposed = DEFAULT_RATE[goalForm.elements.goal.value];
      if (proposed) setChoice(goalForm, 'weeklyRateKg', proposed);
    }
    if (event.target.name === 'goal' || event.target.name === 'weeklyRateKg') showRateField();
    showGoalPreview();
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
    renderPersonalForm(getState().profile, true);
    const warning = manualKcalWarning(getState().profile);  // solo se il nuovo metabolismo basale ha superato l'obiettivo scritto a mano
    flashStatus($('personal-status'), [weightLogged ? 'Salvato ✓ · peso registrato nel diario' : 'Salvato ✓', warning].filter(Boolean).join('. '), warning ? 8000 : 2500);
  });

  // --- ripristino: il file si controlla, si vede che cosa contiene e si sceglie se unire o sostituire (ui/restore.js)
  mountRestore();
  mountRestoreButton($('import-button'), $('import-file'));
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
    const dress = () => {                                  // è una pagina a sé: il tema e la dimensione del testo scelti nell'app glieli diamo noi, prima di mostrarla (di notte non abbaglia)
      applyAppearance(getState().meta.appearance, frame.contentDocument.documentElement);
      frame.classList.remove('opacity-0');
    };
    if (frame.getAttribute('src')) dress();
    else { frame.addEventListener('load', dress, { once: true }); frame.setAttribute('src', 'privacy.html'); }   // caricata solo la prima volta che serve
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

/** Riallinea la pagina ai valori salvati. `opened`: si è appena aperta, e quello che era stato scritto senza salvare non c'è più. */
export function renderSettings(state, opened = false) {
  renderStorageInfo(state);
  const { profile } = state;
  $('last-backup').textContent = state.meta.lastBackupAt
    ? `Ultimo backup: ${lastBackupFmt.format(new Date(state.meta.lastBackupAt))}`
    : 'Non hai ancora scaricato un backup.';
  renderGoalForm(profile, opened);
  $('goal-current').textContent = describeTargets(profile);
  renderManualKcal($('settings-manual-kcal'), profile, { force: opened });
  renderMacroGoals(profile);
  $('exercise-to-goal').checked = profile.exerciseToGoal === true;
  $('exercise-to-goal-paused').textContent = exercisePausedText(profile);
  $('adaptive-tdee-on').checked = profile.adaptiveTdee?.on === true;
  $('adaptive-tdee-status').textContent = keepUnits(adaptiveTdeeText(profile,
    estimateTdee({ logs: state.logs, weights: state.habits.weight, today: todayKey(), bmr: calculateBmr(profile) })));
  renderPersonalForm(profile, opened);
  renderAppearance(state);
  renderExport(state);
  renderAutoBackup(state);
  renderNutrientGoals(profile, opened);
}

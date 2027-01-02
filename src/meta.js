// Logica PURA dei promemoria del dispositivo (`meta`): ultimo backup e suggerimenti già chiusi. Niente DOM, niente storage.
//   meta = { lastBackupAt: ISO | null, backupSnoozedUntil: ISO | null, installHintDismissed: boolean, weightRange: '30' | '90' | 'all', statsPeriod: 'week' | 'month',
//            appearance: { theme: 'auto' | 'light' | 'dark', palette: 'blue' | 'pink', textSize: 'normal' | 'large' | 'xlarge', contrast: 'normal' | 'high' }, reminders }
//   reminders = impostazioni dei promemoria (notifiche dell'app Android): forma e regole in reminders.js
//   autoBackup = backup automatico settimanale (app Android): forma e regole in autoBackup.js
// `meta` NON entra nel file di backup: dice cosa è successo su QUESTO dispositivo (e le preferenze di vista), non cosa contengono i dati.
import { defaultReminders, normalizeReminders, updateReminders } from './reminders.js';
import { emptyAutoBackup, normalizeAutoBackup } from './autoBackup.js';
import { BACKUP_REMINDER_DAYS, BACKUP_SNOOZE_DAYS, BACKUP_MIN_DATA_DAYS, BACKUP_MILESTONE, WEIGHT_RANGES, DEFAULT_WEIGHT_RANGE,
  THEME_OPTIONS, PALETTE_OPTIONS, TEXT_SIZE_OPTIONS, CONTRAST_OPTIONS, DEFAULT_APPEARANCE, STATS_PERIODS, DEFAULT_STATS_PERIOD } from './config.js';

const MS_PER_DAY = 86_400_000;
const isIsoDate = v => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const isWeightRange = id => WEIGHT_RANGES.some(range => range.id === id);
const isStatsPeriod = id => STATS_PERIODS.some(period => period.id === id);

// Aspetto: per ogni campo, le scelte possibili. Un valore sconosciuto (o assente: utenti di prima) torna al default.
const APPEARANCE_CHOICES = { theme: THEME_OPTIONS, palette: PALETTE_OPTIONS, textSize: TEXT_SIZE_OPTIONS, contrast: CONTRAST_OPTIONS };
const isChoice = (field, id) => APPEARANCE_CHOICES[field]?.some(option => option.id === id) ?? false;

/** Aspetto letto dal disco -> sempre completo e valido. */
export function normalizeAppearance(raw) {
  const source = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return Object.fromEntries(Object.keys(DEFAULT_APPEARANCE).map(field => [field, isChoice(field, source[field]) ? source[field] : DEFAULT_APPEARANCE[field]]));
}

export const emptyMeta = () => ({ lastBackupAt: null, backupSnoozedUntil: null, installHintDismissed: false, weightRange: DEFAULT_WEIGHT_RANGE, statsPeriod: DEFAULT_STATS_PERIOD,
  appearance: { ...DEFAULT_APPEARANCE }, reminders: defaultReminders(), autoBackup: emptyAutoBackup() });

/** Dati letti dal disco (assenti, vecchi o rovinati) -> sempre una forma valida. */
export function normalizeMeta(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return emptyMeta();
  return {
    lastBackupAt: isIsoDate(raw.lastBackupAt) ? raw.lastBackupAt : null,
    backupSnoozedUntil: isIsoDate(raw.backupSnoozedUntil) ? raw.backupSnoozedUntil : null,
    installHintDismissed: raw.installHintDismissed === true,
    weightRange: isWeightRange(raw.weightRange) ? raw.weightRange : DEFAULT_WEIGHT_RANGE,   // chiave salvata prima del selettore -> 30 giorni
    appearance: normalizeAppearance(raw.appearance),                                       // chiave salvata prima di «Aspetto» (o del Colore) -> automatico, azzurro, normale
    reminders: normalizeReminders(raw.reminders),                                           // meta salvata prima dei promemoria -> tutti spenti
    statsPeriod: isStatsPeriod(raw.statsPeriod) ? raw.statsPeriod : DEFAULT_STATS_PERIOD,  // chiave salvata prima delle statistiche -> settimana
    autoBackup: normalizeAutoBackup(raw.autoBackup),                                         // meta salvata prima del backup automatico -> spento
  };
}

// Ogni azione restituisce un meta NUOVO (lo store ragiona per sostituzione). `now` si passa nei test.
export const markBackupDone = (meta, now = new Date()) => ({ ...meta, lastBackupAt: now.toISOString(), backupSnoozedUntil: null });
export const snoozeBackupReminder = (meta, now = new Date(), days = BACKUP_SNOOZE_DAYS) =>
  ({ ...meta, backupSnoozedUntil: new Date(now.getTime() + days * MS_PER_DAY).toISOString() });
export const dismissInstallHint = meta => ({ ...meta, installHintDismissed: true });
/** Il periodo del grafico peso. Un id sconosciuto non cambia nulla. */
export const setWeightRange = (meta, id) => (isWeightRange(id) ? { ...meta, weightRange: id } : meta);
/** Cambia UNA scelta dell'aspetto (es. 'theme', 'dark'). Campo o valore sconosciuti: non cambia nulla. */
export const setAppearance = (meta, field, id) => (isChoice(field, id) ? { ...meta, appearance: { ...normalizeAppearance(meta.appearance), [field]: id } } : meta);
/** Cambia i promemoria (vedi updateReminders: un valore non valido non passa). */
export const setReminders = (meta, patch) => ({ ...meta, reminders: updateReminders(meta.reminders, patch) });
/** Accende o spegne il backup automatico. Spegnendolo si dimentica anche l'ultimo errore (non c'è più nulla da segnalare). */
export const setAutoBackupOn = (meta, on) => ({ ...meta, autoBackup: { ...normalizeAutoBackup(meta.autoBackup), on: on === true, failedAt: null } });
/** Backup automatico riuscito: conta anche come backup per il promemoria («Ultimo backup» e niente avviso in Home). */
export const markAutoBackupDone = (meta, now = new Date()) =>
  ({ ...markBackupDone(meta, now), autoBackup: { ...normalizeAutoBackup(meta.autoBackup), lastAt: now.toISOString(), failedAt: null } });
/** Backup automatico non riuscito (cartella non scrivibile, memoria piena): si ricorda per avvisare, e si riprova al prossimo avvio. */
export const markAutoBackupFailed = (meta, now = new Date()) => ({ ...meta, autoBackup: { ...normalizeAutoBackup(meta.autoBackup), failedAt: now.toISOString() } });
/** Il periodo delle statistiche (settimana o mese). Un id sconosciuto non cambia nulla. */
export const setStatsPeriod = (meta, id) => (isStatsPeriod(id) ? { ...meta, statsPeriod: id } : meta);

/**
 * Serve un promemoria di backup? null = no.
 *   - rinvio ("Più tardi") ancora attivo -> null
 *   - nessun backup mai fatto -> { kind: 'never' }, ma solo con almeno BACKUP_MIN_DATA_DAYS giorni di diario (al primo avvio non c'è nulla da salvare)
 *   - ultimo backup più vecchio di BACKUP_REMINDER_DAYS giorni INTERI -> { kind: 'stale', days }
 *   - oggi si è raggiunto un traguardo della serie e il backup non è fresco (BACKUP_MILESTONE) -> { kind: 'milestone', streak }: vale solo quel giorno
 *   - data dell'ultimo backup nel futuro (orologio sballato) -> null
 * @param {{ meta: ReturnType<typeof emptyMeta>, dataDays: number, streak?: { current: number, milestone: number | null, todayLogged: boolean } | null, now?: Date }} input
 *   dataDays = giorni con almeno un alimento (daysWithEntries), streak = computeStreak
 */
export function backupReminder({ meta, dataDays, streak = null, now = new Date() }) {
  if (meta.backupSnoozedUntil && now < new Date(meta.backupSnoozedUntil)) return null;
  if (!meta.lastBackupAt) return dataDays >= BACKUP_MIN_DATA_DAYS ? { kind: 'never' } : null;
  const days = Math.floor((now - new Date(meta.lastBackupAt)) / MS_PER_DAY);
  if (days > BACKUP_REMINDER_DAYS) return { kind: 'stale', days };
  const reachedToday = streak?.todayLogged && streak.current === streak.milestone && streak.milestone >= BACKUP_MILESTONE.from;
  return reachedToday && days >= BACKUP_MILESTONE.minDays ? { kind: 'milestone', streak: streak.current } : null;
}

/**
 * Siamo in Safari su iPhone/iPad, in una scheda del browser (non nell'app aggiunta alla Home)? Pura: i valori li legge la UI.
 * iPadOS finge di essere un Mac: lo si riconosce da `platform === 'MacIntel'` con lo schermo tattile. Chrome, Firefox, Edge e Opera
 * su iOS hanno il loro marcatore nello user agent e restano fuori: il suggerimento descrive i passi di Safari.
 * @param {{ userAgent?: string, platform?: string, maxTouchPoints?: number, standalone?: boolean }} env
 */
export function isIosSafariTab({ userAgent = '', platform = '', maxTouchPoints = 0, standalone = false } = {}) {
  const ios = /iPad|iPhone|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
  const safari = /Safari/.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA/.test(userAgent);
  return ios && safari && !standalone;
}

export const shouldShowInstallHint = (meta, env) => !meta.installHintDismissed && isIosSafariTab(env);

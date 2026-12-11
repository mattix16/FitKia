// Logica PURA del backup automatico (solo nell'app Android): quando farlo, come si chiamano i file e quali copie togliere.
// Scrivere e leggere i file è compito di native.js; decidere e mostrare, di ui/autoBackup.js.
//   meta.autoBackup = { on: boolean, lastAt: ISO | null, failedAt: ISO | null }
//   lastAt = ultimo backup automatico riuscito; failedAt = ultimo tentativo fallito (si mostra un avviso e si riprova al prossimo avvio).
import { AUTO_BACKUP } from './config.js';

const MS_PER_DAY = 86_400_000;
const isIsoDate = v => typeof v === 'string' && !Number.isNaN(Date.parse(v));

/** I file che il backup automatico scrive e riconosce: lo stesso nome del backup manuale (fitkia-backup-AAAA-MM-GG.json). */
export const AUTO_BACKUP_FILE = /^fitkia-backup-(\d{4}-\d{2}-\d{2})\.json$/;

export const emptyAutoBackup = () => ({ on: false, lastAt: null, failedAt: null });

/** Letto dal disco (assente: utenti di prima) -> sempre valido. Spento di default: lo accende l'utente. */
export function normalizeAutoBackup(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return emptyAutoBackup();
  return { on: raw.on === true, lastAt: isIsoDate(raw.lastAt) ? raw.lastAt : null, failedAt: isIsoDate(raw.failedAt) ? raw.failedAt : null };
}

/** È ora di un backup automatico? Acceso, e mai fatto o fatto da almeno `everyDays` giorni. Con l'orologio indietro (ultimo backup «nel futuro») si rifà. */
export function autoBackupDue(auto, now = new Date(), everyDays = AUTO_BACKUP.everyDays) {
  if (!auto.on) return false;
  if (!auto.lastAt) return true;
  const elapsed = now - new Date(auto.lastAt);
  return elapsed < 0 || elapsed >= everyDays * MS_PER_DAY;
}

/** I nomi dei backup in una cartella, dal più recente al più vecchio. Gli altri file (scritti a mano dall'utente, per esempio) si ignorano. */
export const sortBackupNames = names => names.filter(name => AUTO_BACKUP_FILE.test(name)).sort().reverse();

/** I backup da togliere per tenerne solo `keep`: i più vecchi. */
export const backupsToRemove = (names, keep = AUTO_BACKUP.keep) => sortBackupNames(names).slice(keep);

/** La data di un file di backup ('AAAA-MM-GG'), o null se il nome non è di un backup. */
export const backupDateOf = name => AUTO_BACKUP_FILE.exec(name)?.[1] ?? null;

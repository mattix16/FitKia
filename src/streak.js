// La serie di giorni registrati (PURA: niente DOM, niente storage). Si RICALCOLA ogni volta dal diario: nessun contatore che possa andare fuori sincrono.
//   Giorno valido = almeno una voce in un pasto (anche «Solo calorie»). Acqua, note, peso e pasti pianificati per domani non contano: non stanno nel diario dei pasti.
//   Recupero = ogni FREEZE_EVERY giorni registrati di fila se ne guadagna uno (al massimo MAX_FREEZES in riserva). Copre da solo UN giorno saltato tra due registrati:
//   la serie continua, il giorno coperto non si conta e il cammino verso il prossimo Recupero riparte. Due o più giorni saltati: si riparte, la riserva resta.
// Le date sono chiavi 'YYYY-MM-DD' in ora locale (log.js). Qui si contano come giorni di calendario interi: ora legale e fusi non c'entrano.
import { STREAK, STREAK_GLINTS, STREAK_TIERS } from './config.js';

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
/** Numero progressivo del giorno, o null per una data che non esiste (2026-02-31). */
function dayNumber(key) {
  if (typeof key !== 'string' || !DAY_KEY.test(key)) return null;
  const [y, m, d] = key.split('-').map(Number);
  const ms = Date.UTC(y, m - 1, d);
  return new Date(ms).toISOString().slice(0, 10) === key ? ms / 86_400_000 : null;
}
const keyOf = number => new Date(number * 86_400_000).toISOString().slice(0, 10);

/** Il giorno ha almeno un alimento registrato? */
export const isLoggedDay = day => Boolean(day) && Object.values(day).some(entries => Array.isArray(entries) && entries.length > 0);

/**
 * @param {Record<string, object>} logs il diario
 * @param {string} today
 * @returns {{
 *   state: 'dormant' | 'pending_today' | 'active_today' | 'frozen',  // frozen = oggi registrato e ieri salvato da un Recupero
 *   current: number, record: number, todayLogged: boolean,
 *   freezes: number,            // Recuperi in riserva
 *   freezeProgress: number,     // giorni di fila verso il prossimo (0 con la riserva piena)
 *   freezePending: boolean,     // ieri è vuoto e il Recupero lo salva se oggi si registra qualcosa
 *   frozenDates: string[],
 *   milestone: number,          // l'ultimo traguardo raggiunto (0 = nessuno)
 *   lengths: Record<string, number>,  // quanto era lunga la serie in ogni giorno registrato
 *   startedOn: string | null    // il primo giorno della serie attuale
 * }}
 */
export function computeStreak(logs, today, { every = STREAK.freezeEvery, max = STREAK.maxFreezes, milestones = STREAK.milestones } = {}) {
  const now = dayNumber(today);
  const logged = Object.keys(logs ?? {}).filter(key => isLoggedDay(logs[key])).map(dayNumber).filter(n => n !== null && n <= now).sort((a, b) => a - b);
  let current = 0, record = 0, run = 0, freezes = 0, start = null, last = null;
  const frozen = [], lengths = {};
  for (const day of logged) {
    const missed = last === null ? 0 : day - last - 1;
    if (missed === 1 && freezes > 0) { freezes--; run = 0; frozen.push(day - 1); }
    else if (missed > 0 || last === null) { current = 0; run = 0; start = day; }
    current++;
    record = Math.max(record, current);
    lengths[keyOf(day)] = current;
    if (freezes < max && ++run >= every) { freezes++; run = 0; }
    last = day;
  }
  const todayLogged = last === now;
  const gap = last === null ? Infinity : now - last - 1;       // giorni vuoti tra l'ultimo registrato e oggi
  const freezePending = !todayLogged && gap === 1 && freezes > 0;
  if (!todayLogged && gap > 0 && !freezePending) { current = 0; run = 0; start = null; }   // la serie è finita; riserva e record restano
  const frozenDates = frozen.map(keyOf);
  const state = todayLogged ? (frozen.at(-1) === now - 1 ? 'frozen' : 'active_today') : current > 0 ? 'pending_today' : 'dormant';
  return { state, current, record, todayLogged, freezes, freezeProgress: run, freezePending, frozenDates, lengths,
    milestone: milestones.filter(days => days <= current).at(-1) ?? 0, startedOn: start === null ? null : keyOf(start) };
}

/** La fascia di una serie lunga `days` giorni. */
export const streakTier = days => STREAK_TIERS.filter(tier => tier.from <= days).at(-1) ?? STREAK_TIERS[0];

/** Il prossimo passo della fiamma: un colore nuovo (`tier`) o, finiti i colori, una scintilla in più (`tier` null). null = tappe finite. `left` = giorni che mancano. */
export function nextStreakStep(days) {
  const tier = STREAK_TIERS.find(next => next.from > days) ?? null;
  const from = tier?.from ?? STREAK_GLINTS.find(next => next > days);
  return from === undefined ? null : { from, left: from - days, tier };
}

/** Le tappe colorate (senza la brace spenta). Una fascia raggiunta resta tale anche dopo una pausa: vale il record. */
export const streakStages = ({ current, record }) => STREAK_TIERS.filter(tier => tier.from > 0)
  .map(tier => ({ tier, status: tier === streakTier(current) ? 'current' : tier.from <= record ? 'reached' : 'ahead' }));

/**
 * Le ultime `weeks` settimane di calendario (da lunedì), compresi i giorni che mancano alla fine di questa: [{ date, status, isToday, days }].
 * status: 'logged', 'frozen' (salvato da un Recupero), 'missed', 'today' (oggi, ancora vuoto), 'future', 'before' (prima del primo giorno registrato: non è «mancato»).
 * days = quanto era lunga la serie quel giorno (solo se registrato): dà il colore che aveva la fiamma.
 */
export function streakCalendar(logs, today, streak, weeks = STREAK.calendarWeeks) {
  const now = dayNumber(today);
  const monday = now - (new Date(now * 86_400_000).getUTCDay() + 6) % 7 - (weeks - 1) * 7;
  const first = Object.keys(logs ?? {}).filter(key => isLoggedDay(logs[key])).sort()[0] ?? today;
  const frozen = new Set(streak.frozenDates);
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const date = keyOf(monday + i);
    const status = date > today ? 'future' : isLoggedDay(logs[date]) ? 'logged' : date === today ? 'today' : frozen.has(date) ? 'frozen' : date < first ? 'before' : 'missed';
    return { date, status, isToday: date === today, days: streak.lengths[date] };
  });
}

/** La riga che dice com'è messa la serie oggi. Mai un rimprovero. */
export function streakMessage(streak) {
  if (streak.state === 'frozen') return 'Ieri è rimasto vuoto: un Recupero ha salvato la serie.';
  if (streak.state === 'active_today') return streak.current === 1 ? 'Giornata registrata: la fiamma è accesa.' : 'Giornata registrata, ottimo ritmo.';
  if (streak.freezePending) return 'Ieri è rimasto vuoto: registra un pasto oggi e il Recupero salva la serie.';
  if (streak.state === 'pending_today') return 'Registra un pasto per tenere viva la fiamma.';
  return streak.record > 0 ? 'Registra un pasto per riaccendere la fiamma.' : 'Registra il primo pasto per accendere la fiamma.';
}

// ---------- Ciò che NON si ricava dal diario: { freezes: date dei Recuperi già confermati, ignitedOn: ultimo giorno in cui la fiamma si è accesa con l'animazione, hidden } ----------
export const emptyStreakMeta = () => ({ freezes: [], ignitedOn: null, hidden: false });

/** Dati dal disco o da un backup, anche assenti o rovinati -> sempre una forma valida. */
export function normalizeStreakMeta(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return emptyStreakMeta();
  const freezes = Array.isArray(raw.freezes) ? [...new Set(raw.freezes.filter(date => dayNumber(date) !== null))].sort().slice(-STREAK.keepFreezes) : [];
  return { freezes, ignitedOn: dayNumber(raw.ignitedOn) === null ? null : raw.ignitedOn, hidden: raw.hidden === true };
}

/** Il Recupero di ieri da raccontare una volta sola: la data, o null (nessuno, o già confermato). */
export function freezeToConfirm(streak, meta) {
  const date = streak.state === 'frozen' ? streak.frozenDates.at(-1) : null;
  return date && !meta.freezes.includes(date) ? date : null;
}

/** Il registro aggiornato: i Recuperi usati davvero (se un giorno viene registrato in ritardo il suo sparisce), tolto quello ancora da confermare. */
export function syncFreezes(streak, meta) {
  const waiting = freezeToConfirm(streak, meta);
  return streak.frozenDates.filter(date => date !== waiting).slice(-STREAK.keepFreezes);
}

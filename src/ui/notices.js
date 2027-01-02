// Avvisi che proteggono i dati locali:
//   - banner in cima se il salvataggio su disco non riesce (quota piena, navigazione privata);
//   - card in Home, una alla volta: versione nuova pronta, "Aggiungi alla Home" su Safari/iOS, promemoria del backup. Finché c'è, il «prossimo passo» aspetta (input.css).
// La logica che decide COSA mostrare è pura (homeNotice, meta.js); qui si legge il browser e si disegna.
import { backupReminder, shouldShowInstallHint } from '../meta.js';
import { daysWithEntries, todayKey } from '../log.js';
import { persistAll, setState, snoozeBackupReminder, dismissInstallHint } from '../store.js';
import { currentStreak } from './streak.js';
import { exportBackup, backupDoneMessage, BACKUP_FAILED_MESSAGE } from './settings.js';
import { flashStatus } from './forms.js';
import { formatInt } from './format.js';
import { toneIcon } from './icons.js';

const $ = id => document.getElementById(id);

/** Ciò che serve a riconoscere "Safari su iOS in una scheda del browser": si legge SOLO qui, così meta.js resta puro. */
const browserEnv = () => ({
  userAgent: navigator.userAgent,
  platform: navigator.platform,
  maxTouchPoints: navigator.maxTouchPoints,
  standalone: navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches,
});

const action = (name, label, main = false) => `<button type="button" data-notice="${name}" class="${main ? 'btn-soft h-11 flex-1 text-sm' : 'min-h-11 px-4 text-sm font-semibold text-muted'}">${label}</button>`;
const BACKUP_ACTIONS = action('backup', 'Scarica un backup', true) + action('snooze', 'Più tardi');

/** Contenuto della card. Solo stringhe nostre e numeri (niente testo dell'utente): innerHTML è sicuro. */
const NOTICES = {
  update: () => ({ icon: 'update', title: 'È pronta una versione nuova', text: 'Il diario resta com\'è. Se preferisci, arriva da sola quando riapri l\'app.',
    actions: action('update', 'Aggiorna ora', true) + action('later', 'Più tardi') }),
  install: () => ({ icon: 'install', title: 'Aggiungi Fitkia alla Home',
    text: 'In Safari i dati di un sito possono sparire dopo una settimana senza usarlo. Tocca Condividi e poi «Aggiungi alla schermata Home».',
    actions: action('dismiss-install', 'Ho capito', true) }),
  never: () => ({ icon: 'backup', title: 'Un backup, per stare tranquilli', text: 'Il diario vive solo su questo dispositivo: un file di backup lo riporta su un altro telefono, quando serve.', actions: BACKUP_ACTIONS }),
  stale: ({ days }) => ({ icon: 'backup', title: `Ultimo backup ${formatInt(days)} giorni fa`, text: 'Quello che hai segnato dopo vive solo su questo dispositivo.', actions: BACKUP_ACTIONS }),
  milestone: ({ streak }) => ({ icon: 'backup', title: `${formatInt(streak)} giorni di fila`, text: 'Un buon momento per metterli al sicuro: vivono solo su questo dispositivo.', actions: BACKUP_ACTIONS }),
};

/** Quale avviso mostrare in Home, se ce n'è uno. Solo sul giorno di oggi: un giorno passato ha già la sua fascia in cima. Pura. */
export function homeNotice(state, env, now = new Date()) {
  if (!state.profile || state.view !== 'home' || state.viewedDay) return null;
  if (state.updateReady) return { kind: 'update' };
  if (shouldShowInstallHint(state.meta, env)) return { kind: 'install' };
  return backupReminder({ meta: state.meta, dataDays: daysWithEntries(state.logs), streak: currentStreak(state, todayKey(now)), now });
}

/** La card di un avviso (testo HTML: si prova senza DOM). */
export function noticeMarkup(notice) {
  const { icon, title, text, actions } = NOTICES[notice.kind](notice);
  return `<div class="hairline rounded-2xl bg-surface p-4">
    <div class="flex items-start gap-3">${toneIcon(icon, { size: 20 })}
      <div class="min-w-0 flex-1"><p class="text-sm font-bold">${title}</p><p class="mt-0.5 text-[0.8125rem] leading-snug text-muted">${text}</p></div></div>
    <div class="mt-3 flex gap-2">${actions}</div></div>`;
}

async function downloadBackup() {
  try {
    const name = await exportBackup();                   // null = nell'app Android l'utente ha chiuso il menu "Condividi": niente da dire
    if (name) flashStatus($('app-toast'), backupDoneMessage(name), 4000);
  } catch {
    flashStatus($('app-toast'), BACKUP_FAILED_MESSAGE, 4000);
  }
}

/** Collega gli eventi UNA volta sola. `onUpdate` passa alla versione nuova dell'app (ui/appUpdate.js). */
export function mountNotices({ onUpdate }) {
  $('storage-backup').addEventListener('click', downloadBackup);
  $('storage-retry').addEventListener('click', persistAll);
  $('notice').addEventListener('click', event => {
    const chosen = event.target.closest('[data-notice]')?.dataset.notice;
    if (chosen === 'update') onUpdate();
    if (chosen === 'later') setState({ updateReady: false });
    if (chosen === 'backup') downloadBackup();
    if (chosen === 'snooze') snoozeBackupReminder();
    if (chosen === 'dismiss-install') dismissInstallHint();
  });
}

export function renderNotices(state) {
  // Banner: visibile anche in onboarding (il salvataggio del profilo può fallire). Senza profilo non c'è nulla da esportare.
  $('storage-alert').classList.toggle('hidden', !state.saveFailed);
  $('storage-backup').classList.toggle('hidden', !state.profile);

  const box = $('notice');
  const notice = homeNotice(state, browserEnv());
  const key = notice ? JSON.stringify(notice) : '';
  if (box.dataset.shown === key) return;                  // non si ridisegna ciò che c'è già: il focus resta sul pulsante
  box.dataset.shown = key;
  box.classList.toggle('hidden', !notice);
  box.innerHTML = notice ? noticeMarkup(notice) : '';
}

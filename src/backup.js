// Logica PURA del backup: cosa finisce nel file e come si riassume. Il CONTROLLO del file importato è validateBackup
// (validation.js); scaricare e leggere il file (Blob, FileReader) è compito della UI.
import { SCHEMA_VERSION, BACKUP } from './config.js';
import { normalizeLabelPhotos } from './labelPhoto.js';
import { normalizeStreakMeta } from './streak.js';

/** Fotografia di tutti i dati persistiti (non la vista corrente): profilo, diario, acqua/peso/integratori, alimenti, preferiti, note del giorno,
 *  foto delle etichette (solo quelle di alimenti tuoi che ci sono ancora). */
export function buildBackup(state, now = new Date()) {
  return {
    app: BACKUP.appId,
    schema: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    profile: state.profile,
    logs: state.logs,
    habits: state.habits,
    customFoods: state.customFoods,
    favorites: state.favorites ?? [],
    journal: state.journal ?? {},
    measures: state.measures ?? [],
    exercises: state.exercises ?? {},
    plans: state.plans ?? {},
    streak: normalizeStreakMeta(state.streak),            // Recuperi confermati, ultima accensione, badge nascosto: la serie si ricalcola dal diario
    labelPhotos: normalizeLabelPhotos(state.labelPhotos ?? {}, state.customFoods),
  };
}

/** Il testo del file: senza spazi, che dopo anni di diario sarebbero più di un terzo del peso. */
export const serializeBackup = backup => JSON.stringify(backup);

/** fitkia-backup-YYYY-MM-DD.json con la data LOCALE ('sv-SE' formatta già come ISO). */
export const backupFileName = (now = new Date()) => `fitkia-backup-${now.toLocaleDateString('sv-SE')}.json`;

/** "1 peso" / "3 pesi" (anche "0 pesi"). */
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Riassunto da mostrare prima di sovrascrivere i dati: "Mattia · 12 giorni di diario · 1 peso · ... · 4 giorni con note" */
export function describeBackup({ profile, logs, habits, customFoods, favorites = [], journal = {}, labelPhotos = {}, measures = [], exercises = {} }) {
  return [
    profile.name,
    count(Object.keys(logs).length, 'giorno di diario', 'giorni di diario'),
    count(habits.weight.length, 'peso', 'pesi'),
    count(customFoods.length, 'alimento personale', 'alimenti personali'),
    count(favorites.length, 'pasto preferito', 'pasti preferiti'),
    // Le note si nominano solo se ci sono: un backup di prima delle note non deve dire «0 giorni con note».
    ...(Object.keys(journal).length > 0 ? [count(Object.keys(journal).length, 'giorno con note', 'giorni con note')] : []),
    ...(measures.length > 0 ? [count(measures.length, 'giorno con misure', 'giorni con misure')] : []),
    ...(Object.keys(exercises).length > 0 ? [count(Object.keys(exercises).length, 'giorno con attività', 'giorni con attività')] : []),
    ...(Object.keys(labelPhotos).length > 0 ? [count(Object.keys(labelPhotos).length, 'foto di etichetta', 'foto di etichette')] : []),
  ].join(' · ');
}

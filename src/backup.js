// Logica PURA del backup: cosa finisce nel file. Il CONTROLLO del file importato è validateBackup (validation.js), l'anteprima e «Unisci» sono in mergeBackup.js;
// scaricare e leggere il file (Blob, FileReader) è compito della UI.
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

# Piano: note del giorno, esportazione, aspetto

Spec: `docs/superpowers/specs/2026-12-06-note-esportazione-aspetto-design.md`. Ogni passo con i suoi test (`node --test`).

1. [x] `config.js`: `STORAGE_KEYS.journal`, `MOODS`, `NOTE_MAX_LENGTH`, opzioni di aspetto, `EXPORT_RANGES`.
2. [x] `journal.js` puro (setNote, setMood, normalizeJournal) e store (`saveDayNote`, `saveDayMood`, hydrate, restoreAll, resetAll).
3. [x] Backup: `journal` in `buildBackup`, `cleanJournal` in `validateBackup`, «N giorni con note» nel riassunto. SCHEMA_VERSION resta 3.
4. [x] `meta.appearance` (normalizeAppearance, setAppearance) fuori dal backup.
5. [x] `pdf.js` (WinAnsi, larghezze Helvetica, a capo, tabelle, pagine numerate, xref) e `export.js` (giorni del periodo, CSV, PDF).
6. [x] `native.js`: `shareFile` (testo o base64) che pulisce anche i diari condivisi prima; `shareTextFile` resta per il backup.
7. [x] UI: card «Note del giorno» (Home), «Aspetto» ed «Esporta il diario» (Impostazioni); `applyAppearance` all'avvio e a ogni render.
8. [x] CSS: tema per attributo (`data-theme`, `data-contrast`, `data-text`), vetro e velature come variabili, testo in rem, contrasti rivisti.
9. [x] `sw.js`: nuovi moduli nel precache, VERSION v23.
10. [x] Prova nel browser (Playwright): nota salvata da sola, umore, download di PDF e CSV, tema scuro, testo grande, contrasto alto. Nessun errore in console.

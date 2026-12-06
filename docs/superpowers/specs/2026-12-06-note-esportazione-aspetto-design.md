# Note del giorno, esportazione per il nutrizionista, aspetto e accessibilità

Data: 2026-12-06. Tre funzioni indipendenti, una PR sola (si toccano negli stessi file: store, backup, impostazioni, CSS).

## 1. Note e umore del giorno

**Cosa.** Per ogni giorno del diario: un campo di testo libero («Note del giorno», max 1000 caratteri) e l'umore su 5 livelli.

| id | emoji | etichetta |
|----|-------|-----------|
| 1 | 😣 | Pessimo |
| 2 | 🙁 | Così così |
| 3 | 😐 | Normale |
| 4 | 🙂 | Bene |
| 5 | 😄 | Ottimo |

Toccare di nuovo l'umore scelto lo toglie (nessun umore = «non detto», mai un valore di default).

**Dove si vede.** In Home, una card «Note del giorno» sotto «Diario alimentare»: lavora sul giorno mostrato (oggi o il giorno passato aperto da Progressi), come i pasti.
Salvataggio automatico mentre si scrive (dopo 600 ms di pausa, e comunque all'uscita dal campo); sotto il campo «Salvato ✓».

**Dati.** Chiave nuova `fitkia:v1:journal` = `{ 'YYYY-MM-DD': { note: string, mood: 1..5 | null } }`, logica pura in `src/journal.js`.
Un giorno senza nota né umore sparisce dall'oggetto (niente giorni vuoti salvati). Come `favorites`, è una chiave **opzionale**: chi aggiorna trova `{}`,
nessun dato cambia forma, quindi **SCHEMA_VERSION resta 3** (stessa regola scritta in config.js).

**Backup.** Il file contiene `journal`. Un backup vecchio senza `journal` si importa (diario note vuoto). `validateBackup` ripulisce ogni giorno
(data valida, testo ≤ 1000 caratteri, umore intero 1..5 o null), e rifiuta tutto il file se una voce è rovinata, come per il resto.
Il riassunto prima del ripristino dice anche «N note».

## 2. Esportazione per il nutrizionista (CSV e PDF, offline)

**Dove.** Impostazioni, card nuova «Esporta il diario», tra «Dati personali» e «Backup». Scelta del periodo: 7 giorni, 30 giorni, 90 giorni, tutto.
Due pulsanti: «PDF» e «CSV (Excel)». Nel browser il file si scarica; nell'app Android si apre «Condividi» (e-mail, WhatsApp, Drive…), come il backup.

**Periodo.** Ultimi N giorni di calendario fino a oggi compreso. Entrano solo i giorni con almeno un dato (alimenti, nota, umore, acqua o peso).

**CSV.** Pensato per Excel in italiano: separatore `;`, virgola decimale, UTF-8 con BOM (gli accenti si leggono), una riga per alimento più una riga
«Totale giorno» per ogni giorno con acqua, peso, umore e nota. Colonne:
`Data; Tipo; Pasto; Alimento; Grammi; kcal; Proteine (g); Carboidrati (g); Grassi (g); Fibre (g); Grassi saturi (g); Sale (g); Zuccheri (g); Acqua (ml); Peso (kg); Umore; Note`.
Un valore sconosciuto (fibre ecc.) è una cella vuota, mai 0. Le celle che iniziano con `= + - @` prendono un apostrofo davanti (niente formule
eseguite da Excel a partire dal nome di un alimento o da una nota).

**PDF.** A4, generato da un modulo puro (`src/pdf.js`, nessuna libreria, nessuna rete): font Helvetica integrato nei lettori PDF, codifica WinAnsi
(accenti italiani, «», —, €). Le emoji non esistono in quel font: l'umore si scrive a parole. Contenuto:
1. intestazione: «Diario alimentare di <nome>», periodo, obiettivo kcal e macro del profilo, data di creazione;
2. riepilogo: tabella con un giorno per riga (kcal, proteine, carboidrati, grassi, acqua, peso, umore) e la media dei giorni con alimenti;
3. dettaglio: per ogni giorno i pasti con gli alimenti (grammi, kcal) e la nota.
Pagine numerate («Pagina 2 di 5»). Il testo troppo lungo va a capo.

**Perché un generatore nostro.** `window.print()` nella WebView di Android non fa nulla; le librerie PDF pesano centinaia di KB e andrebbero
messe nel precache. Un PDF di solo testo e linee si scrive in ~200 righe, si prova con `node --test`, e funziona uguale ovunque.

## 3. Aspetto e accessibilità

Card «Aspetto» nelle Impostazioni, tre scelte (schede `segmented`):
- **Tema**: Automatico (segue il telefono, come oggi) · Chiaro · Scuro.
- **Testo**: Normale · Grande (115%) · Molto grande (130%).
- **Contrasto**: Normale · Alto (testo secondario più scuro/chiaro, bordi delle card visibili, campi con il bordo).

Sono preferenze di QUESTO dispositivo: stanno in `meta.appearance` e non entrano nel backup (come il periodo del grafico del peso).
Si applicano come attributi su `<html>` (`data-theme`, `data-text`, `data-contrast`), letti dal CSS. Le dimensioni del testo in px
(`text-[17px]`…) diventano rem, così «Testo grande» ingrandisce davvero tutto. Il colore della barra di sistema (`theme-color`) segue il tema scelto.

Contrasto: con «Normale» si correggono i colori che oggi sono sotto 4,5:1 dove portano informazione (vedi test `contrast.test.js`, che calcola
il rapporto WCAG dai valori del CSS); con «Alto» testo e testo secondario ≥ 7:1.

## Fuori da qui
Dizionario alimenti, pasti salvati, statistiche: altri lavori in corso. Nessuna rete, nessun permesso nuovo.

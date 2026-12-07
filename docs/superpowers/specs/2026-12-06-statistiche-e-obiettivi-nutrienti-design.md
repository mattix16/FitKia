# Obiettivi dei nutrienti e statistiche settimanali e mensili (design doc, 2026-12-06)

Richiesta del proprietario: (1) obiettivi giornalieri per fibre, sale, zuccheri e grassi saturi, con indicatori e avvisi in Home; (2) statistiche settimanali e mensili di calorie, macro e peso, con il confronto tra periodi. Questo documento dice cosa si è deciso e perché.

**Cambia una decisione della Fase 2** (`2026-11-28-nutrienti-estesi-e-ricette-design.md`, ruling 2, «nessun obiettivo e nessun avviso»): ora gli obiettivi ci sono, perché li ha chiesti il proprietario, sono valori di riferimento dichiarati come tali e ognuno si cambia o si spegne. Le altre regole della Fase 2 restano: un valore sconosciuto non è zero, «—» e mai «0 g».

## Obiettivi dei nutrienti

### Valori di riferimento (scelta confermata dal proprietario: attivi da subito)

| Nutriente | Tipo | Valore | Fonte |
| --- | --- | --- | --- |
| Fibre | almeno | 25 g | EFSA, LARN (adulti) |
| Grassi saturi | al massimo | 10% delle kcal ÷ 9 (22 g a 2000 kcal) | OMS, LARN |
| Sale | al massimo | 5 g | OMS |
| Zuccheri (totali) | al massimo | 15% delle kcal ÷ 4 (75 g a 2000 kcal) | LARN (zuccheri totali) |

Saturi e zuccheri seguono l'obiettivo di kcal del profilo, quindi cambiano se cambia l'obiettivo. Il 15% è per gli zuccheri **totali** (quelli delle etichette): il 10% dell'OMS riguarda gli zuccheri liberi, che le etichette non distinguono.

### Contratto dei dati (nessun nuovo schema)

- `profile.nutrientGoals` = `{ fiberG, satFatG, saltG, sugarsG }`, ognuno `'auto'` (valore di riferimento), `'off'` o un numero di grammi nei limiti di `NUTRIENT_GOALS[].limits`. **Campo facoltativo**: un profilo senza vale tutto `'auto'` (`DEFAULT_NUTRIENT_GOAL`), quindi `SCHEMA_VERSION` resta 3.
- `nutrientGoals.js` (puro): `normalizeNutrientGoals`, `cleanNutrientGoals` (backup, tutto o niente), `referenceGrams`, `resolveNutrientGoals(scelte, kcal)`, `nutrientGoalStatus(totale, obiettivo)`, `nutrientWarnings`.
- `validateNutrientGoals` (modulo Impostazioni): casella spenta = `'off'` (i grammi non si guardano), campo vuoto = `'auto'`, numero = quel valore o errore sul campo.
- Backup: il profilo porta `nutrientGoals` se c'è; un valore rovinato rifiuta il file come ogni altro dato; i backup di prima restano validi.

### Stato rispetto all'obiettivo (rulings)

1. **Totale parziale = «almeno questo».** Se supera un limite, il limite è superato davvero (`over`, avviso); se le fibre raggiungono il minimo, è raggiunto. Se sta sotto, la riga aggiunge «finora, con i dati che ci sono».
2. **Nessun dato = nessuno stato** (`none`): barra vuota e la sola riga dell'obiettivo, mai «sotto il minimo».
3. **«Vicino al limite» dal 90%** (`NUTRIENT_NEAR_SHARE`), barra arancione; **rosso solo oltre il limite**, come i macro. Si confronta il numero arrotondato che si legge.
4. **Le fibre non danno avvisi** durante il giorno: sotto il minimo è normale finché il giorno non è finito.

### Cosa si vede

- **Home, «Dettagli»**: ogni nutriente seguito ha valore, barra e una riga («Obiettivo: almeno 25 g», «Limite: 5 g», «Vicino al limite di 75 g», «Oltre il limite di 5 g», «… raggiunto ✓»). Un limite superato si vede **anche a «Dettagli» chiuso**: il testo grigio della riga diventa «Sale e zuccheri oltre il limite», in rosso. A chi usa un lettore di schermo la barra lo dice a parole (`aria-valuetext`).
- **Impostazioni, «Obiettivi dei nutrienti»** (tra «Obiettivo e attività» e «Dati personali»): per ogni nutriente una casella per seguirlo e un campo dei grammi; il segnaposto è il valore consigliato, sotto c'è la fonte («meno del 10% delle kcal, cioè 21 g per 1898 kcal»).

## Statistiche settimanali e mensili

### Contratto

- `stats.js` (puro): `periodBounds(kind, oggi, offset)` (settimana da lunedì a domenica, mese di calendario; offset ≤ 0), `periodSummary(logs, pesate, periodo, kcalObiettivo, oggi)`, `comparePeriods(questo, prima)`.
- `meta.statsPeriod` = `'week' | 'month'` (preferenza del dispositivo, come `weightRange`, fuori dal backup). Lo spostamento indietro con «‹» non si salva.

### Rulings

1. **Medie sui giorni completi**, come «Ultimi 7 giorni»: un giorno vuoto non è un giorno a 0 kcal, oggi è in corso. «Giorni registrati: 5 su 6 (oggi escluso)».
2. **Settimane di calendario (lun-dom) e mesi di calendario**, non finestre mobili: si confrontano periodi uguali e con un nome («Settimana scorsa», «Ottobre 2026»). Si torna indietro fino a 24 periodi.
3. **Il peso si confronta sulla media delle pesate** di ciascun periodo (una pesata sola oscilla troppo); a parte, la variazione tra la prima e l'ultima pesata del periodo.
4. **Il confronto è neutro**: grigio, col segno («−200 kcal sulla settimana prima», «come la settimana prima»). Nessun colore di giudizio: scendere di kcal è bene per chi dimagrisce e male per chi vuole aumentare.
5. **Il grafico è per gli occhi** (`aria-hidden`): colonne delle kcal con la linea dell'obiettivo, rosse oltre il 105% come in «Ultimi 7 giorni». Le stesse informazioni sono nelle righe sotto, per tutti. Le colonne del mese non sono pulsanti (31 colonne sarebbero bersagli troppo piccoli); per aprire un giorno resta «Ultimi 7 giorni».

## Verifica

- Test: 648 verdi (`node --test`). Nuovi: `test/nutrientGoals.test.js` (riferimenti, scelte, stato con totali parziali, avvisi, profilo, modulo, backup andata e ritorno) e `test/stats.test.js` (settimane col cambio d'ora, mesi corti e cambio d'anno, medie, peso, confronto, markup); aggiornati `dashboard`, `markup`, `meta`.
- Nel browser (375 px, chiaro e scuro, 45 giorni di dati finti): avviso a «Dettagli» chiuso, barre e righe con totali parziali, statistiche di settimana, settimana scorsa e mese, errore sul campo del sale (0,5 g), salvataggio con sale a 8,5 g e zuccheri spenti, nessun errore in console.

## Aperto

- Le statistiche non mostrano ancora le medie di fibre, sale, zuccheri e saturi né quanti giorni si è rimasti nei limiti: con la copertura di oggi (il dizionario grande non ha ancora quei valori) sarebbero quasi sempre parziali.
- `sw.js` passa a `v29` (main è a `v28`): se entra dopo un altro ramo che la alza, prende il numero successivo.

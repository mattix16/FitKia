# Solo calorie, copia da un altro giorno, «Più usati» (design doc, 2026-12-08)

Voci 7 e 8 della roadmap «Fitkia e le app di punta» (aggiunta rapida; copia pasto e frequenti), chieste da Mattia il 2026-12-08.

## Obiettivi

1. **Solo calorie** — registrare kcal (obbligatorie) e macro (facoltativi) senza cercare un alimento.
2. **Da un altro giorno** — copiare nel pasto aperto un pasto di un giorno qualsiasi, anche da un altro pasto.
3. **Copia su oggi** — da un giorno passato aperto in Home, copiare tutto il giorno su oggi.
4. **Più usati** — accanto ai Recenti, gli alimenti registrati più volte in 90 giorni, con il «+» di sempre.

Anti-obiettivi: cambiare la forma delle voci esistenti, nuove chiavi in localStorage, rete.

## Dati

- Un'aggiunta rapida è una voce del diario come le altre, con `foodId: null`, `quick: true` e grammi FINTI (`QUICK_ADD.grams` = 100): ogni voce ha i
  grammi, quindi backup e versioni precedenti la leggono (una versione vecchia mostra «100 g», ma non scarta il backup). L'app non mostra né scala quei grammi
  (`scaleEntry` → null). Macro non scritti = 0. Limiti: kcal 1–5000, macro 0–500 g, nome fino a 40 caratteri (vuoto = «Aggiunta rapida»).
- `quick` passa da `normalizeLogs`, dai pasti salvati (`snapshot`) e dal backup (`cleanEntry`). Esportazione: CSV con i grammi vuoti, PDF senza grammi.
- Nessuna voce rapida nei Recenti o nei Più usati (`recentFoods` le salta).
- Nessun dato nuovo esce dal telefono: `privacy.html` non cambia.

## Interfaccia

- Foglio alimenti, vista Aggiungi a ricerca vuota: due scorciatoie «Solo calorie» e «Da un altro giorno» (non mentre si sceglie un ingrediente).
- Vista `quick`: modulo kcal/macro/nome, «Aggiungi» nel piede; dalla vista Pasto un tocco su una voce rapida la riapre («Salva le modifiche», poi si torna al pasto).
- Vista `copy`: chip del pasto da copiare (di default quello aperto), fino a 7 giorni recenti (60 giorni indietro) con data, alimenti e kcal; un campo data per
  un giorno qualsiasi. Il tocco copia con «Annulla» e torna ad aggiungere.
- Schede «Recenti | Più usati» sopra la lista: si vedono solo se le due liste sono diverse.
- Home, striscia del giorno passato: «Copia su oggi» (solo se il giorno ha qualcosa), poi si torna a oggi con «Annulla».

## Test

- `test/quickAdd.test.js`: voce rapida, totali, niente scala, niente Recenti, Più usati, `copyMeal` verso un altro pasto, `copyDay`, `mealSources`,
  `validateQuickAdd`, pasti salvati e backup che tengono `quick`.
- `test/store.test.js`: `addQuickEntry`, `copyMealFrom`, `copyDayFrom` con annulla.
- `npm run e2e`: solo calorie e correzione, da un altro giorno con annulla, schede Recenti/Più usati, copia su oggi con annulla.

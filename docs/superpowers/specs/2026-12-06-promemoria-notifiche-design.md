# Promemoria pasti e acqua (notifiche locali) — design

Roadmap M5 (Android): «notifiche locali». Tutto offline, nessun server.

## Cosa fa
- Card **Promemoria** in Impostazioni (solo nell'app Android; nel browser e nella PWA la card dice che servono l'app).
- **Pasti**: un interruttore e un orario per ciascun pasto di `MEALS` (proposti: colazione 08:00, pranzo 13:00, cena 20:00, snack 16:30).
- **Acqua**: un interruttore, una fascia «dalle/alle» (09:00–21:00) e un intervallo (ogni 1, 2 o 3 ore).
- Tutto **spento di default**: il permesso di Android 13+ si chiede al primo interruttore acceso (dopo il tocco). Se è negato l'interruttore torna spento e la card spiega dove riattivarlo.
- **Intelligenti per oggi**: il promemoria di un pasto già segnato oggi salta; quelli dell'acqua saltano se l'obiettivo del giorno è raggiunto.
- **Tocco** sulla notifica: un pasto apre il foglio alimenti su quel pasto di oggi; l'acqua porta alla Home.

## Come
- `src/reminders.js` (puro): forma delle impostazioni (`normalizeReminders`, `updateReminders`) e `planReminders`, che restituisce le notifiche dei prossimi `REMINDERS.daysAhead` (7) giorni, una per una, con id stabili tra 7000 e 7999.
- Le impostazioni stanno in `meta.reminders` (sono del dispositivo: non entrano nel backup; nessun cambio di schema).
- `src/ui/reminders.js`: card e sincronizzazione. A ogni cambio di stato (e al ritorno nell'app) il piano si ricalcola; se la firma è cambiata, `native.replaceReminders` cancella i NOSTRI promemoria in attesa e programma i nuovi (attesa di 800 ms: dieci tocchi sull'acqua fanno una sola programmazione).
- Plugin `@capacitor/local-notifications@8` (allarmi `allowWhileIdle`; ripristino dopo il riavvio del telefono incluso nel plugin). Icona della barra di stato `ic_stat_fitkia` (anello e goccia, vettoriale).

## Ipotesi (da confermare)
- Orari proposti e fascia dell'acqua come sopra.
- Finestra di 7 giorni: se l'app non si apre per una settimana, i promemoria si fermano finché non la si riapre.
- Niente permesso `USE_EXACT_ALARM`: il plugin dichiara `SCHEDULE_EXACT_ALARM`; dove Android non lo concede l'avviso arriva con qualche minuto di ritardo.

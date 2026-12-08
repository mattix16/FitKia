# Ricerca alimenti più ordinata (8 dicembre 2026)

Mattia, provando l'app: «la ricerca ancora non mi convince, caotica». Il beta test dello stesso giorno dice che i risultati sono quasi sempre giusti,
ma l'elenco si legge male. Qui sia il ranking sia la presentazione.

## Ranking
- **La stessa parola, non la stessa radice** (`wordForms` in `src/data/searchText.js`): singolare e plurale dell'italiano (mela/mele, pollo/polli,
  pesca/pesche, fico/fichi, arancia/arance), plurali irregolari (uovo/uova) e «pan» per «pane». «pizza» non è più «pizzo», «parmigiano» non è «parmigiana»,
  «pesca» non è «pesce». Nel dizionario grande ogni parola cercata deve iniziare una parola del prodotto per com'è scritta (prima bastava la radice:
  «pasta» trovava «pastorizzato», «pane» trovava «panna»).
- **Dizionario curato**: le parole intere in un altro punto del nome («Succo di mela», «Torta di mele») vengono prima di un nome che inizia con la parola
  scritta a metà («Melanzane»).
- **Scritto a metà**: tra i prodotti che hanno solo l'inizio della parola vince la parola più comune tra i risultati («yog» → yogurt, non la marca Yoga).
- **Recenti in cima**: a parità di livello, gli alimenti del dizionario registrati di recente vengono prima (`matchFoods(..., { used })`); i prodotti di marca
  registrati di recente vengono prima di tutti se la ricerca li nomina con parole intere (`search(..., { prefer })`).

## Presentazione
- Sezioni con titolo: «I tuoi alimenti», «Alimenti comuni», «Prodotti di marca».
- La marca sulla seconda riga, prima della porzione: sulla prima si tagliava.
- Doppioni: stesso nome, stessa marca, kcal entro il 5% → una riga sola (la più rilevante). Il codice a barre li trova ancora tutti.
- I chip delle marche contano solo i prodotti con le parole cercate nel nome («La Pasta di Camerino» non è più il primo chip di «pasta»).

## Non qui
Pulizia dei dati del dizionario (marche scritte in due modi, nomi uguali alla marca, kcal impossibili): serve rigenerare `foods-it.tsv` sul PC di Mattia.

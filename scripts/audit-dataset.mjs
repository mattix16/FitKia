// Il controllo a tappeto dei dati degli alimenti (2026-12-09): legge il dizionario grande (src/data/foods-it.tsv) e il dizionario curato (src/data/foods.js),
// cerca doppioni, valori incoerenti, nomi e marche sporchi, codici a barre malformati, sinonimi contesi o fuorvianti, bevande misurate in grammi,
// e scrive due file:
//
//   npm run audit:dataset -- [--out cartella] [--dictionary file.tsv]
//
//   controllo-dataset.md   il rapporto: per ogni controllo quante righe e qualche esempio;
//   controllo-dataset.tsv  l'elenco completo, una riga per rilievo, da aprire con Excel. La colonna «approva» si riempie con sì o no: le righe approvate
//                          si copiano in scripts/data/dictionary-overrides.tsv (azioni togli, nome, marca, porzione, nascondi) e valgono a ogni ripasso o rigenerazione.
//
// Non cambia nulla: legge e basta. I rilievi «automatici» sono quelli che la pulizia del dizionario (npm run build:dictionary) corregge già da sola:
// dopo un ripasso devono essere zero. La cartella predefinita è quella sopra il progetto (come per --report di build:dictionary): i file non devono finire nell'app.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDictionary } from './lib/dictionary.mjs';
import { CHECKS, auditCurated, auditDictionary, auditDrinks, formatFindings, summarize } from './lib/audit.mjs';
import { portionFor, typicalPortion } from '../src/data/portions.js';
import { FOODS, flatFoods } from '../src/data/foods.js';
import { extendedMismatches } from '../src/nutrition.js';

const USAGE = 'uso: npm run audit:dataset -- [--out cartella] [--dictionary file.tsv]';
const EXAMPLES = 8;

function parseArgs(argv) {
  const options = { out: resolve('..'), dictionary: fileURLToPath(new URL('../src/data/foods-it.tsv', import.meta.url)) };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') options.out = argv[++i];
    else if (argv[i] === '--dictionary') options.dictionary = argv[++i];
    else throw new Error(`argomento non riconosciuto: ${argv[i]}\n${USAGE}`);
  }
  if (!options.out || !options.dictionary) throw new Error(USAGE);
  return options;
}

/** Il rapporto in Markdown: i numeri per gruppo e per controllo, poi per ogni controllo la proposta e qualche esempio (presi a intervalli regolari, non solo i primi). */
export function formatMarkdown(findings, { rows, curated, date }) {
  const n = value => value.toLocaleString('it-IT');
  const summary = summarize(findings);
  const lines = [`# Controllo a tappeto del dataset alimenti (${date})`, '',
    `Righe controllate: ${n(rows)} prodotti del dizionario grande e ${n(curated)} voci del dizionario curato (con i loro sinonimi).`,
    `Rilievi: ${n(findings.length)}, di cui ${n(findings.filter(item => item.auto).length)} che la pulizia del dizionario corregge già da sola.`, '',
    '| Gruppo | Controllo | Righe | Automatici |', '|---|---|---:|---:|',
    ...summary.map(({ group, title, count, auto }) => `| ${group} | ${title} | ${n(count)} | ${auto ? n(auto) : ''} |`), ''];
  for (const { check, title, count } of summary) {
    if (count === 0) continue;
    const items = findings.filter(item => item.check === check);
    const step = Math.max(1, Math.floor(items.length / EXAMPLES));
    lines.push(`## ${title} (${n(count)})`, '', CHECKS[check].proposal, '');
    for (let i = 0; i < items.length && i / step < EXAMPLES; i += step) {
      const item = items[i];
      lines.push(`- ${item.name}${item.brand ? ` · ${item.brand}` : ''} (${item.code}): ${item.kcal} kcal, P ${item.protein} C ${item.carbs} G ${item.fat}. ${item.detail}`);
    }
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}

async function main() {
  const { out, dictionary } = parseArgs(process.argv.slice(2));
  const rows = parseDictionary(await readFile(dictionary, 'utf8'));
  const flat = flatFoods(FOODS);
  const findings = [...auditDictionary(rows, { portionFor }), ...auditDrinks(rows, typicalPortion), ...auditCurated(FOODS, flat, rows, extendedMismatches)];
  const order = Object.keys(CHECKS);
  findings.sort((a, b) => order.indexOf(a.check) - order.indexOf(b.check));
  await mkdir(out, { recursive: true });
  const date = new Date().toISOString().slice(0, 10);
  await writeFile(join(out, 'controllo-dataset.md'), formatMarkdown(findings, { rows: rows.length, curated: flat.length, date }));
  await writeFile(join(out, 'controllo-dataset.tsv'), formatFindings(findings));
  for (const { title, count, auto } of summarize(findings)) if (count) console.log(`  ${String(count).padStart(6)}  ${title}${auto ? ` (${auto} automatici)` : ''}`);
  console.log(`Rapporto: ${join(out, 'controllo-dataset.md')}\nElenco completo: ${join(out, 'controllo-dataset.tsv')}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(error => { console.error(`ERRORE: ${error.message}`); process.exit(1); });

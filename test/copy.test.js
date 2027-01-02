// Il tono di voce: le frasi che si leggono nell'app non urlano e non sgridano. Si controllano le stringhe di src/ e il testo di index.html e privacy.html.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { macroSummary } from '../src/ui/macroGoals.js';
import { validateMacroGoals } from '../src/macroGoals.js';
import { daySummary } from '../src/daySummary.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(ROOT, ...parts), 'utf8');

/** Le stringhe di un modulo, senza commenti, markup e pezzi di codice: [frase, file]. */
function sentences(file) {
  const code = read(...file.split('/')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{}(,])\/\/[^\n]*/g, '$1');
  return [...code.matchAll(/'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)]
    .map(match => (match[1] ?? match[2]).replace(/\\'/g, '\'').replace(/\$\{[^{}]*\}/g, '…').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(text => (text.match(/[a-zàèéìòù]{2,}/gi) ?? []).length >= 2)
    .map(text => [text, file]);
}
const visible = html => read(html).replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, '\n').split('\n').map(text => text.trim()).filter(Boolean).map(text => [text, html]);
const files = [...readdirSync(join(ROOT, 'src')).filter(name => name.endsWith('.js')).map(name => `src/${name}`), ...readdirSync(join(ROOT, 'src', 'ui')).filter(name => name.endsWith('.js')).map(name => `src/ui/${name}`), 'src/data/barcode.js', 'src/data/foodSource.js'];
const all = [...files.flatMap(sentences), ...visible('index.html'), ...visible('privacy.html')];

test('nessun punto esclamativo nelle frasi dell\'app', () => {
  assert.ok(all.length > 600, `trovate solo ${all.length} frasi`);
  assert.deepEqual(all.filter(([text]) => /[a-zàèéìòù»)…]\s?!(?![=\w])/i.test(text) && !/=>|&&|\|\|/.test(text)), []);
});

test('nessuna parola che sgrida, mette fretta o colpevolizza', () => {
  const HARSH = /\b(sbagliat[oaie]|hai sbagliato|non puoi|devi|vietat[oaie]|attenzione|fallit[oaie]|peccato|colpa|sgarr\w+|eccesso|esagerat\w+|subito!|male)\b|di troppo|to-do|deve fare/i;
  assert.deepEqual(all.filter(([text]) => HARSH.test(text) && !/=>|&&|\|\|/.test(text)), []);
});

test('un errore dice come andare avanti: macro che non fanno 100%, zuccheri oltre il riferimento', () => {
  assert.equal(macroSummary({ mode: 'percent', protein: 30, carbs: 45, fat: 30 }, 2000).total, 'Totale 105% · 5 in più');
  assert.equal(validateMacroGoals({ mode: 'percent', protein: '30', carbs: '45', fat: '30' }).errors.total, 'Il totale fa 105%: per salvare serve 100%.');
  const sweet = { id: 'a', name: 'x', grams: 100, kcal: 2000, protein: 120, carbs: 200, fat: 60, fiberG: 30, saltG: 1, sugarsG: 90 };
  assert.match(daySummary({ day: { lunch: [sweet] }, goalKcal: 2000, macros: { protein: 100 }, nutrientGoals: { sugarsG: { kind: 'max', grams: 75 } } }).improve, /^Zuccheri a 90 g, oltre i 75 g di riferimento: conta la media della settimana, non un giorno\.$/);
});

test('un solo alimento è «copiato», non «copiati»: il participio davanti a un conteggio passa da formatFoodsDone', () => {
  const plural = files.flatMap(file => read(...file.split('/')).split('\n').filter(line => /(?:copiat|aggiunt)i [^`]*\$\{formatFoodCount\(/i.test(line)).map(line => `${file}: ${line.trim().slice(0, 100)}`));
  assert.deepEqual(plural, []);
});

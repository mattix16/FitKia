// Il sistema visivo «Comfort»: colori con un significato solo dai loro token, movimenti brevi e senza rimbalzi, niente stili orfani.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(ROOT, ...parts), 'utf8');
const css = read('src', 'styles', 'input.css').replace(/\/\*[\s\S]*?\*\//g, '');
const sources = [read('index.html'), ...['src', 'src/ui'].flatMap(dir => readdirSync(join(ROOT, dir)).filter(name => name.endsWith('.js')).map(name => read(dir, name)))].join('\n');

test('«sopra il target» non è un errore: usa la terracotta (over), mai il rosso degli errori', () => {
  for (const file of ['dashboard.js', 'stats.js', 'diary.js', 'daySummary.js']) assert.doesNotMatch(read('src/ui', file), /\b(?:bg|text|stroke|fill)-danger\b/, file);
});

test('movimenti: tra 100 e 250 ms, niente rimbalzi; più lenti solo il respiro e l\'accensione della fiamma', () => {
  const SLOW = /streak-breathe|streak-out|streak-in|streak-rise|boot-in/;
  const moves = [...css.matchAll(/(?:transition|animation)(?:-duration|-delay)?\s*:\s*([^;}]+)/g)].map(match => match[1]).filter(value => !SLOW.test(value) && !/!important/.test(value));
  assert.ok(moves.length > 15, `trovati solo ${moves.length} movimenti`);
  for (const value of moves) {
    for (const [, amount, unit] of value.matchAll(/(?<![\d.])(\d*\.?\d+)(ms|s)\b/g)) {
      const ms = Number(amount) * (unit === 's' ? 1000 : 1);
      assert.ok(ms === 0 || ms <= 250, `${ms} ms in «${value.trim()}»`);
    }
  }
  const config = read('tailwind.config.cjs');
  for (const [, x1, y1, x2, y2] of (css + config).matchAll(/cubic-bezier\(([\d.-]+),\s*([\d.-]+),\s*([\d.-]+),\s*([\d.-]+)\)/g)) {
    for (const y of [y1, y2]) assert.ok(Number(y) >= 0 && Number(y) <= 1, `cubic-bezier(${x1},${y1},${x2},${y2}) rimbalza`);
  }
  for (const [name, ms] of sources.matchAll(/\bduration-(\d+)\b/g)) assert.ok(Number(ms) <= 250, name);
});

test('niente stili orfani: ogni classe di input.css e ogni variabile del tema si usa davvero', () => {
  const classes = new Set([...css.replace(/@apply[^;]+;/g, '').matchAll(/\.([a-z][a-z0-9-]*)(?=[\s.:,>{[#)~+])/g)].map(match => match[1]));
  const orphanClasses = [...classes].filter(name => !new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(sources));
  assert.deepEqual(orphanClasses, []);
  const defined = new Set([...css.matchAll(/(?<=[\s{;])--([a-z][a-z0-9-]*)\s*:/g)].map(match => match[1]));
  const config = read('tailwind.config.cjs');
  const everywhere = css + sources;
  const orphanVars = [...defined].filter(name => !everywhere.includes(`var(--${name})`) && !(config.includes(`'${name}'`) && new RegExp(`-${name}(?![\\w-])`).test(everywhere)));
  assert.deepEqual(orphanVars, []);
});

test('ciò che è pianificato ha un solo tratteggio (.planned), più tenue al buio che alla luce', () => {
  assert.equal(/\bborder border-dashed border-(?:deep|brand)/.test(sources), false);   // (la linea dell'obiettivo nel grafico è un'altra cosa: border-t)
  assert.ok((sources.match(/(?<![\w-])planned(?![\w-])/g) ?? []).length >= 5);
  const alpha = start => { const from = css.indexOf('{', css.indexOf(start)); return Number(css.slice(from, css.indexOf('}', from)).match(/--dash-alpha:\s*([\d.]+)/)[1]); };
  const [light, dark] = [alpha(':root {'), alpha(':root[data-theme="dark"] {')];
  assert.ok(dark <= 0.3 && dark < light, `chiaro ${light}, scuro ${dark}`);
});

test('i titoli non gridano: niente maiuscolo forzato (solo la prima lettera di una data)', () => {
  const shouting = (css + sources).match(/(?<!first-letter:)\buppercase\b/g) ?? [];
  assert.deepEqual(shouting, []);
});

test('il contorno del fuoco guida chi usa la tastiera e non compare dopo ogni tocco: lo mostrano sempre solo i campi di testo', () => {
  assert.match(css, /(?:^|\n)\s*:focus-visible\s*\{\s*outline: 2px solid/);
  const always = [...css.matchAll(/(\.[\w-]+)[^{}]*\{[^{}]*(?<![\w-])focus:(?:ring|outline)[^{}]*\}/g)].map(match => match[1]);
  assert.deepEqual(always, ['.field-input']);
  assert.equal(/class="[^"]*(?<![\w-])focus:(?:ring|outline)/.test(sources), false);
});

test('nei testi della pagina un numero resta con la sua unità: «100 g» non va a capo a metà', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const split = [...html.matchAll(/<\w+([^<>]*)>([^<>]*\d (?:kcal|kg|g|ml|L|cm|min)(?![\p{L}\d])[^<>]*)</gu)].filter(([, attributes]) => !attributes.includes('whitespace-nowrap')).map(match => match[2].trim());
  assert.deepEqual(split, []);
});

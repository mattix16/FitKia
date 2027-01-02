// La versione è una sola, "version" di package.json: tutto il resto la ripete. Una copia rimasta indietro al prossimo rilascio si vede qui.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { APP_VERSION } from '../src/config.js';

const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const { version } = JSON.parse(read('package.json'));

test('app (Impostazioni e segnalazioni), package-lock, Android, README e CHANGELOG dicono la versione di package.json', () => {
  assert.match(version, /^\d+\.\d+\.\d+$/);
  const lock = JSON.parse(read('package-lock.json'));
  const copies = {
    'src/config.js': APP_VERSION,
    'package-lock.json': lock.version,
    'package-lock.json (radice)': lock.packages[''].version,
    'android/app/build.gradle': read('android/app/build.gradle').match(/^\s*versionName\s+"([^"]+)"/m)?.[1],
    'readme.md': read('readme.md').match(/Versione \*\*(\d+\.\d+\.\d+)\*\*/)?.[1],
    'CHANGELOG.md, la prima in alto': read('CHANGELOG.md').match(/^## (\d+\.\d+\.\d+) ·/m)?.[1],
  };
  for (const [file, copy] of Object.entries(copies)) assert.equal(copy, version, file);
});

test('la cache del service worker porta la stessa versione: un suffisso «-2», «-3» per una correzione che esce senza cambiarla', () => {
  const cache = read('sw.js').match(/const VERSION = '([^']+)';/)[1];
  assert.match(cache, new RegExp(`^${version.replaceAll('.', '\\.')}(?:-\\d+)?$`));
});

test('la versione si legge in fondo alle Impostazioni', () => {
  assert.match(read('index.html'), /<p id="app-version"/);
  assert.match(read('src/ui/settings.js'), /\$\('app-version'\)\.textContent = `Fitkia \$\{APP_VERSION\}`/);
});

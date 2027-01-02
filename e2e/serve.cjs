// Serve i file del progetto alle prove nel browser con page.route: nessun server da avviare. Con BASE_URL si prova un server vero.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const BASE = process.env.BASE_URL || 'http://fitkia.test/';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.tsv': 'text/tab-separated-values', '.txt': 'text/plain', '.md': 'text/plain' };

// Il motore del browser: Chromium, se non si dice altro. Con BROWSER=webkit si prova quello di Safari (su iPhone lo usano tutti), con BROWSER=firefox quello di Firefox.
const launch = () => require('playwright')[process.env.BROWSER || 'chromium'].launch();

async function serveFiles(ctx) {
  if (process.env.BASE_URL) return;
  await ctx.route(BASE + '**', route => {
    const rel = decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.join(root, rel);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: 'non trovato' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
}

module.exports = { root, BASE, TYPES, launch, serveFiles };

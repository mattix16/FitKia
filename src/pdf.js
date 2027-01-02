// Un generatore di PDF PICCOLO e PURO: testo, righe e rettangoli su pagine A4. Niente librerie, niente rete, niente DOM: si prova con node --test
// e gira uguale nel browser e nella WebView di Android (dove window.print() non fa nulla).
//
// Font: Helvetica e Helvetica-Bold, i "font base" che ogni lettore PDF ha già, quindi non si incorporano. Codifica WinAnsi: copre l'italiano
// (à è é ì ò ù), «», —, €, ’. Ciò che non c'è (le emoji) diventa "?": chi scrive il documento usa le parole.
// Il risultato è una "stringa binaria" (un carattere = un byte, 0..255): pdfToBytes la trasforma in Uint8Array, btoa in base64.

const PAGE = { width: 595.28, height: 841.89 };   // A4 in punti (1/72 di pollice)

// Larghezze dei caratteri 32..255 in millesimi di em (metriche AFM di Adobe, codifica WinAnsi): servono per andare a capo e allineare a destra.
const WIDTHS = {
  regular: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,350,556,350,222,556,333,1000,556,556,333,1000,667,333,1000,350,611,350,350,222,222,333,333,350,556,1000,333,1000,500,333,944,350,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500],
  bold: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,350,556,350,278,556,500,1000,556,556,333,1000,667,333,1000,350,611,350,350,278,278,500,500,350,556,1000,333,1000,556,333,944,350,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556],
};

// I caratteri Unicode che WinAnsi mette tra 128 e 159 (dove Latin-1 ha i caratteri di controllo). Da 160 a 255 WinAnsi e Latin-1 coincidono.
const WIN_ANSI_EXTRA = {
  '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e,
  '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f,
};
const LOOKALIKE = { '−': '-', '→': '->', '≥': '>=', '≤': '<=', '≈': '~', '\u2009': ' ', '\u202f': ' ', '\u00a0': ' ', '\t': ' ' };   // segni, spazi sottili e "non a capo"
// Le emoji (anche fatte di più caratteri, e le bandiere) con lo spazio prima. ® © ™ sono «pittogrammi» per Unicode, ma Helvetica li ha: restano.
const EMOJI = /\s*(?:(?![©®™])\p{Extended_Pictographic}(?:\p{Emoji_Modifier}|\uFE0F|\u200D\p{Extended_Pictographic})*|\p{Regional_Indicator}+)/gu;

/** Testo -> stringa WinAnsi (un byte per carattere). Gli a capo diventano spazi (vanno gestiti prima, riga per riga); ciò che non esiste in WinAnsi
 *  perde gli accenti se li ha (ā -> a) o diventa "?". Le emoji spariscono: un "?" in fondo a una nota sembrerebbe una domanda. */
export function toWinAnsi(text) {
  const source = String(text ?? '').normalize('NFC');
  const plain = source.replace(EMOJI, '');
  let out = '';
  for (const char of (plain === source ? source : plain.trim()).replace(/[\r\n]+/g, ' ')) {
    const mapped = LOOKALIKE[char] ?? char;
    const code = mapped.codePointAt(0);
    if ((code >= 32 && code <= 126) || (code >= 160 && code <= 255)) out += mapped;
    else if (WIN_ANSI_EXTRA[mapped]) out += String.fromCharCode(WIN_ANSI_EXTRA[mapped]);
    else if (/\p{M}|\u200d/u.test(mapped)) continue;                  // accenti staccati, selettori di variante
    else {
      const base = mapped.normalize('NFD')[0];
      out += base.charCodeAt(0) >= 32 && base.charCodeAt(0) <= 126 ? base : '?';
    }
  }
  return out;
}

/** Larghezza in punti di un testo GIÀ in WinAnsi. */
export function textWidth(winAnsi, size, bold = false) {
  const widths = bold ? WIDTHS.bold : WIDTHS.regular;
  let units = 0;
  for (let i = 0; i < winAnsi.length; i++) units += widths[winAnsi.charCodeAt(i) - 32] ?? 556;
  return (units * size) / 1000;
}

/** Spezza un testo (anche con a capo) in righe che stanno in `maxWidth` punti. Una parola più lunga della riga si taglia. Restituisce righe GIÀ in WinAnsi. */
export function wrapText(text, maxWidth, size, bold = false) {
  const lines = [];
  for (const paragraph of String(text ?? '').split(/\r?\n/)) {
    let line = '';
    for (let word of toWinAnsi(paragraph).split(' ').filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (textWidth(candidate, size, bold) <= maxWidth) { line = candidate; continue; }
      if (line) lines.push(line);
      while (textWidth(word, size, bold) > maxWidth && word.length > 1) {       // parola lunghissima (un URL): si taglia dove serve
        let cut = word.length - 1;
        while (cut > 1 && textWidth(word.slice(0, cut), size, bold) > maxWidth) cut--;
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      line = word;
    }
    lines.push(line);
  }
  return lines;
}

/** Taglia un testo WinAnsi con "…" perché stia in `maxWidth` (celle di tabella). */
function fitText(winAnsi, maxWidth, size, bold) {
  if (textWidth(winAnsi, size, bold) <= maxWidth) return winAnsi;
  const ellipsis = String.fromCharCode(0x85);
  let cut = winAnsi.length;
  while (cut > 0 && textWidth(winAnsi.slice(0, cut) + ellipsis, size, bold) > maxWidth) cut--;
  return winAnsi.slice(0, cut) + ellipsis;
}

const escapePdf = s => s.replace(/[\\()]/g, c => `\\${c}`);
const num = n => (Math.round(n * 100) / 100).toString();
const rgb = ([r, g, b]) => `${num(r / 255)} ${num(g / 255)} ${num(b / 255)}`;
const INK = [30, 30, 36];

/**
 * Documento a scorrimento: si scrive dall'alto in basso e le pagine si aggiungono da sole. Coordinate in punti, `y` dall'ALTO (si converte all'uscita).
 *   doc.text('Titolo', { size: 18, bold: true }); doc.table(colonne, righe); doc.gap(8); const pdf = doc.toPdf();
 */
export class PdfDocument {
  constructor({ margin = 40, title = 'Documento', footer = '' } = {}) {
    this.margin = margin;
    this.title = title;
    this.footer = footer;
    this.pages = [];
    this.addPage();
  }

  get contentWidth() { return PAGE.width - 2 * this.margin; }
  get bottom() { return PAGE.height - this.margin - 18; }          // spazio per il piè di pagina

  addPage() { this.ops = []; this.pages.push(this.ops); this.y = this.margin; }

  /** Va a pagina nuova se mancano `height` punti. Restituisce true se ha girato pagina. */
  ensure(height) {
    if (this.y + height <= this.bottom) return false;
    this.addPage();
    return true;
  }

  gap(points) { this.y += points; }

  /** Testo (va a capo da solo). `x` è il rientro dal margine. */
  text(text, { size = 10, bold = false, color = INK, x = 0, width = this.contentWidth - x, lineHeight = 1.35 } = {}) {
    for (const line of wrapText(text, width, size, bold)) {
      this.ensure(size * lineHeight);
      this.drawText(line, this.margin + x, this.y + size, { size, bold, color });
      this.y += size * lineHeight;
    }
  }

  /** Titolo di una sezione: se sotto non ci stanno altri `keep` punti va a pagina nuova, così non resta da solo in fondo. */
  heading(text, { size = 12.5, keep = 60 } = {}) {
    this.ensure(size * 1.35 + 4 + keep);
    this.text(text, { size, bold: true });
    this.gap(4);
  }

  /** Una fila di riquadri, ognuno con un numero grande: [{ label, value, note }]. Etichetta e nota vanno a capo da sole; la fila è alta quanto il più alto. */
  tiles(items, { gap = 8, padding = 8 } = {}) {
    const width = (this.contentWidth - gap * (items.length - 1)) / items.length, inner = width - 2 * padding;
    const parts = items.map(({ label, value, note }) => [
      ...wrapText(label, inner, 8).map(line => ({ line, size: 8, color: [90, 90, 100], leading: 11 })),
      { line: fitText(toWinAnsi(value), inner, 16, true), size: 16, bold: true, color: INK, leading: 22 },
      ...wrapText(note, inner, 8).map(line => ({ line, size: 8, color: [90, 90, 100], leading: 11 })),
    ]);
    const height = 2 * padding + Math.max(...parts.map(lines => lines.reduce((sum, { leading }) => sum + leading, 0)));
    this.ensure(height);
    parts.forEach((lines, i) => {
      const left = this.margin + i * (width + gap);
      this.ops.push(`0.95 0.95 0.965 rg ${num(left)} ${num(PAGE.height - this.y - height)} ${num(width)} ${num(height)} re f`);
      let y = this.y + padding;
      for (const { line, size, bold = false, color, leading } of lines) {
        this.drawText(line, left + padding, y + (leading + size * 0.72) / 2, { size, bold, color });   // centrato nella sua riga (le maiuscole sono alte il 72% del corpo)
        y += leading;
      }
    });
    this.y += height;
  }

  /** Linea orizzontale sottile su tutta la larghezza. */
  rule({ color = [210, 210, 216], width = 0.6 } = {}) {
    this.ensure(4);
    this.ops.push(`${rgb(color)} RG ${num(width)} w ${num(this.margin)} ${num(PAGE.height - this.y)} m ${num(PAGE.width - this.margin)} ${num(PAGE.height - this.y)} l S`);
    this.y += 4;
  }

  /**
   * Tabella: `columns` = [{ label, width (frazione della larghezza, la somma fa 1), align: 'left' | 'right' }], `rows` = array di array di testi.
   * Le celle troppo lunghe si accorciano con "…". L'intestazione si ripete in cima a ogni pagina nuova. Righe alterne su fondo grigio chiaro.
   * Una riga con `{ bold: true, cells }` al posto dell'array è in grassetto (es. la media).
   */
  table(columns, rows, { size = 9, rowHeight = size * 1.9 } = {}) {
    const widths = columns.map(column => column.width * this.contentWidth);
    const header = () => {
      this.ops.push(`0.93 0.93 0.95 rg ${num(this.margin)} ${num(PAGE.height - this.y - rowHeight)} ${num(this.contentWidth)} ${num(rowHeight)} re f`);
      this.drawRow(columns.map(column => column.label), columns, widths, rowHeight, size, true, [80, 80, 90]);
    };
    this.ensure(rowHeight * 2);
    header();
    rows.forEach((row, index) => {
      if (this.ensure(rowHeight)) header();
      const { cells, bold } = Array.isArray(row) ? { cells: row, bold: false } : row;
      if (index % 2 === 1) this.ops.push(`0.975 0.975 0.98 rg ${num(this.margin)} ${num(PAGE.height - this.y - rowHeight)} ${num(this.contentWidth)} ${num(rowHeight)} re f`);
      this.drawRow(cells, columns, widths, rowHeight, size, bold, INK);
    });
  }

  drawRow(cells, columns, widths, rowHeight, size, bold, color) {
    let x = this.margin;
    const padding = 4;
    cells.forEach((cell, i) => {
      const text = fitText(toWinAnsi(cell), widths[i] - 2 * padding, size, bold);
      const left = columns[i].align === 'right' ? x + widths[i] - padding - textWidth(text, size, bold) : x + padding;
      this.drawText(text, left, this.y + rowHeight / 2 + size * 0.35, { size, bold, color });
      x += widths[i];
    });
    this.y += rowHeight;
  }

  /** Scrive testo GIÀ in WinAnsi a (x, y) con y dall'alto, sulla linea di base. */
  drawText(winAnsi, x, y, { size, bold, color }) {
    this.ops.push(`BT /${bold ? 'F2' : 'F1'} ${num(size)} Tf ${rgb(color)} rg ${num(x)} ${num(PAGE.height - y)} Td (${escapePdf(winAnsi)}) Tj ET`);
  }

  /** Chiude il documento: piè di pagina ("Pagina 2 di 5") su ogni pagina, poi oggetti, tabella xref e trailer. Stringa binaria (un byte per carattere). */
  toPdf() {
    const total = this.pages.length;
    const objects = [];                                               // objects[i] = corpo dell'oggetto i+1
    const add = body => { objects.push(body); return objects.length; };
    const catalog = add('');                                          // si riempie quando si conoscono le pagine
    const pagesId = add('');
    const regular = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const bold = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const pageIds = this.pages.map((ops, index) => {
      const footer = [this.footer, `Pagina ${index + 1} di ${total}`].filter(Boolean).join('   ·   ');
      const text = toWinAnsi(footer);
      const footerOp = `BT /F1 8 Tf 0.45 0.45 0.5 rg ${num(PAGE.width - this.margin - textWidth(text, 8))} ${num(this.margin - 14)} Td (${escapePdf(text)}) Tj ET`;
      const stream = [...ops, footerOp].join('\n');
      const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      return add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 ${regular} 0 R /F2 ${bold} 0 R >> >> /Contents ${content} 0 R >>`);
    });
    objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${total} >>`;
    const info = add(`<< /Title (${escapePdf(toWinAnsi(this.title))}) /Producer (Fitkia) >>`);

    let pdf = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
    const offsets = objects.map((body, index) => {
      const offset = pdf.length;
      pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
      return offset;
    });
    const xref = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`;
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return pdf;
  }
}

/** Stringa binaria -> byte (per il Blob da scaricare). */
export function pdfToBytes(binary) {
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

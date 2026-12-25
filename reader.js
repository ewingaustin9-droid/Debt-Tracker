// Reads a photo of a receipt, or a screenshot of a note, on the phone itself.
// Free: no account, no key, and the picture never leaves the device.
// readPicture(blob, {signal, onProgress}) -> {readable, kind, store, items: [{name, price, taxable}], tax, other, total}
{
const base = new URL('vendor/ocr/', document.baseURI).href;

/* ---------- Picture to lines of text ---------- */

// Even out shadows and turn light-on-dark screenshots into dark-on-light.
async function clean(blob) {
  const img = new Image(), url = URL.createObjectURL(blob);
  try { img.src = url; await img.decode(); } finally { URL.revokeObjectURL(url); }
  const side = Math.max(img.naturalWidth, img.naturalHeight), k = Math.min(1.8, 2600 / side, 1500 / Math.min(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'), w = c.width = Math.round(img.naturalWidth * k), h = c.height = Math.round(img.naturalHeight * k);
  const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h), p = d.data, g = new Uint8ClampedArray(w * h);
  const hist = new Uint32Array(256);
  for (let i = 0; i < g.length; i++) hist[g[i] = (p[i * 4] * 299 + p[i * 4 + 1] * 587 + p[i * 4 + 2] * 114) / 1000]++;
  let half = 0, mid = 0; while ((half += hist[mid]) < g.length / 2) mid++;
  if (mid < 110) for (let i = 0; i < g.length; i++) g[i] = 255 - g[i];
  // Divide each spot by the average brightness around it.
  const r = Math.round(Math.max(w, h) / 40), sum = new Float64Array((w + 1) * (h + 1));
  for (let j = 0; j < h; j++) for (let i = 0, row = 0; i < w; i++) sum[(j + 1) * (w + 1) + i + 1] = sum[j * (w + 1) + i + 1] + (row += g[j * w + i]);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = Math.max(0, i - r), b = Math.min(w, i + r + 1), t = Math.max(0, j - r), u = Math.min(h, j + r + 1);
    const mean = (sum[u * (w + 1) + b] - sum[t * (w + 1) + b] - sum[u * (w + 1) + a] + sum[t * (w + 1) + a]) / ((b - a) * (u - t));
    const v = Math.min(255, Math.max(0, (g[j * w + i] / (mean || 1) - .45) * 460)), n = (j * w + i) * 4;
    p[n] = p[n + 1] = p[n + 2] = v;
  }
  x.putImageData(d, 0, 0);
  return c;
}

let lib;
const load = () => lib ||= new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = base + 'tesseract.min.js';
  s.onload = ok; s.onerror = () => { lib = null; no(Error('The scanner didn’t load. Check your connection and try again.')); };
  document.head.append(s);
});

// Words that sit at the same height belong to one line, even when a wide gap separates name and price.
function rows(blocks) {
  const words = (blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => l.words))).filter(w => w.text.trim() && w.confidence > 15);
  const tall = words.map(w => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b)[words.length >> 1] || 1, out = [];
  for (const w of words.sort((a, b) => a.bbox.y0 + a.bbox.y1 - b.bbox.y0 - b.bbox.y1)) {
    const y = (w.bbox.y0 + w.bbox.y1) / 2, row = out.find(r => Math.abs(r.y - y) < tall * .55);
    if (row) { row.words.push(w); row.y += (y - row.y) / row.words.length; } else out.push({ y, words: [w] });
  }
  return out.map(r => r.words.sort((a, b) => a.bbox.x0 - b.bbox.x0).map(w => w.text).join(' '));
}

/* ---------- Lines of text to items, tax and total ---------- */

const CENTS = /(^|\s|[$S§(:-])([-−–~]?)\s?[$S§]?\s?(\d{1,3}(?:,\d{3})+|\d{1,6})\s?[.,]\s?(\d{2})\s?([-−–)]?)(?=$|[^\d%.,])/g;
const DOLLARS = /([-−–]?)\s?\$\s?(\d{1,3}(?:,\d{3})+|\d{1,6})(?![\d.,]*\d)/g;
const num = s => +s.replace(/,/g, '');
const plain = s => s.toLowerCase().replace(/0/g, 'o').replace(/[1|!]/g, 'l');
const any = (...w) => RegExp(`\\b(${w.join('|')})\\b`);
const SUB = /\bsu[bh6]\s?-?\s?tota[li]/, TOTAL = /\b(tota[li]|balance|amount due|amt due|still owe[ds]?|left to pay|remaining)\b/;
const NOTTOTAL = any('savings?', 'saved', 'items?', 'discounts?', 'points', 'number', 'tax');
const TAX = any('tax', 'taxes', 'hst', 'gst', 'pst', 'vat', 'tax\\d', 'taxl'), NOTTAX = /\b(taxable|before tax|excl|tax id|exempt)/;
const EXTRA = any('tip', 'gratuity', 'fees?', 'delivery', 'deposit', 'crv', 'service charge', 'surcharge', 'shipping');
const OFF = any('discount', 'coupon', 'promo', 'off', 'rebate', 'savings?', 'markdown'), SAVED = /\b(you saved|total savings?|saved)\b/;
const TENDER = any('change', 'cash', 'visa', 'mastercard', 'master card', 'amex', 'american express', 'discover', 'debit', 'credit', 'card', 'tend', 'tender', 'tendered', 'auth', 'approved', 'approval', 'payment', 'account', 'apple pay', 'gift card', 'suggested', 'purchase');
const PAID = /\b(paid|payment|sent|gave|venmo\w*|zelle\w*|cash ?app\w*|returned|payed)\b/, PAIDFOR = /\b(paid|payed|payment) (for|on)\b/;
const TIME = /\b\d{1,2}:\d{2}\b/, DATE = /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2},? \d{4})\b/i;

function amount(line, loose) {
  let m, last = null;
  for (const re of loose ? [CENTS, DOLLARS] : [CENTS]) {
    re.lastIndex = 0;
    while ((m = re.exec(line))) {
      const cents = re === CENTS, v = cents ? num(m[3]) + m[4] / 100 : num(m[2]);
      last = { value: v, minus: !!(cents ? m[2] || (m[5] && m[5] !== ')') || (m[1] === '(' && m[5] === ')') : m[1]), at: m.index + (cents ? m[1].replace('-', '').length : 0), end: m.index + m[0].length };
    }
    if (last) return last;
  }
  if (loose === 'bare' && (m = /^(.*[a-z].*?)[\s:=-]+(\d{1,5})$/i.exec(line)) && !/\bx$/i.test(m[1])) return { value: +m[2], minus: false, at: m[1].length, end: line.length };
  return null;
}
const name = s => s.replace(/^[\s\W_]*(?:(?:[oOQ0©®°]{1,2}|e)\s+)*(?:\d{5,}\s+)?/, '').replace(/^\d{1,2}[.)]\s+/, '').replace(/\s*\b\d{6,}\b.*$/, '').replace(/[\s.:=_~|$§*-]+$/, '').trim();

function understand(lines) {
  lines = lines.map(l => l.replace(/[“”"`]/g, '').replace(/(^|\s)\|(?=\s|$)/g, '$1I').replace(/\s+/g, ' ').trim()).filter(l => l.length > 1);
  const all = plain(lines.join('\n')), cents = lines.filter(l => amount(l)).length;
  const hints = [SUB, TAX, TENDER, /\b(receipt|thank you|cashier|register|store|server|table|order|qty|tel|invoice)\b/, /\d{3}[-. )]+\d{3}[-. ]\d{4}/].filter(re => re.test(all) || re.test(lines.join('\n'))).length;
  const note = !(hints >= 2 && cents >= 2);
  const loose = note && (lines.some(l => /\$\s?\d/.test(l)) || cents > 1 ? true : 'bare');
  const items = [], totals = []; let store = '', pending = '', tax = 0, bigTax = 0, other = 0, done = false;
  lines.forEach((line, n) => {
    if (note && (TIME.test(line) || DATE.test(line) || /^\W*(notes?|done|all icloud|icloud)\W*$/i.test(line))) return;
    const a = amount(line, loose), low = plain(line);
    if (!a) {
      const t = name(line);
      if (!store && !items.length && n < 6 && (t.match(/[a-z]/gi) || []).length > 2 && !TIME.test(line) && !DATE.test(line)) store = t;
      else pending = TIME.test(line) || DATE.test(line) || /\d{3}[-. )]+\d{3}[-. ]\d{4}/.test(line) ? '' : t;
      return;
    }
    let label = name(line.slice(0, a.at)); const after = line.slice(a.end).trim();
    if (note && label.length < 2) label = name(after);
    const keep = pending; pending = '';
    if (SUB.test(low)) return;
    if (TAX.test(low) && !NOTTAX.test(low) && !(TOTAL.test(low) && /incl/.test(low))) { if (TOTAL.test(low)) bigTax = a.value; else tax += a.value; return; }
    if ((TOTAL.test(low) && !NOTTOTAL.test(low)) || (note && /^(i |you )?owe[ds]?$/i.test(label))) { totals.push(a.value); done = !note; return; }
    if (SAVED.test(low) || (!note && TOTAL.test(low))) return;
    if (EXTRA.test(low) && !/%.*%/.test(low)) { if (!done || !totals.length) { other += a.value; } return; }
    if (note && PAID.test(low) && !PAIDFOR.test(low)) { other -= a.value; return; }
    if (done || (!note && TENDER.test(low))) return;
    if (OFF.test(low) || (a.minus && !note)) { if (!note && items.length && !OFF.test(low)) items[items.length - 1].price = Math.round((items[items.length - 1].price - a.value) * 100) / 100; else other -= a.value; return; }
    if (!note && /@/.test(line) && line.slice(0, a.at).trim().endsWith('@')) { pending = keep; return; }   // "2 @ 3.49": the price of one, not the line
    if (/@/.test(label) || (label.match(/[a-z]/gi) || []).length < 2) label = keep || label.replace(/.*@.*/, '');
    if (!a.value || (label.match(/[a-z]/gi) || []).length < 2 && !note) { if (a.value && label) label = 'Item'; else if (!a.value) return; }
    items.push({ name: label || 'Item', price: a.value, flag: (/^[A-Z]{1,2}\b/.exec(after) || [''])[0] });
  });
  const yes = items.some(i => /^(T|TX|X|A)$/.test(i.flag)), no = items.some(i => /^(F|N|NF|O|E|B)$/.test(i.flag));
  const total = totals.length ? (note ? totals[totals.length - 1] : Math.max(...totals)) : 0;
  const cent = v => Math.round(v * 100) / 100;
  return {
    readable: items.length > 0 || total > 0, kind: note ? 'note' : 'receipt', store: store.slice(0, 60),
    items: items.map(i => ({ name: i.name, price: i.price, taxable: yes ? /^(T|TX|X|A)$/.test(i.flag) : no ? !/^(F|N|NF|O|E|B)$/.test(i.flag) : true })),
    tax: cent(bigTax || tax), other: cent(other), total
  };
}

window.readPicture = async (blob, { signal, onProgress = () => {} } = {}) => {
  const [canvas] = await Promise.all([clean(blob), load()]);
  let worker;
  const stop = () => worker?.terminate();
  signal?.addEventListener('abort', stop);
  try {
    worker = await Tesseract.createWorker('eng', 1, {
      workerPath: base + 'worker.min.js', corePath: base + 'tesseract-core-simd-lstm.wasm.js', langPath: base.replace(/\/$/, ''),
      logger: m => m.status === 'recognizing text' && onProgress(m.progress), errorHandler: () => {}
    });
    if (signal?.aborted) return null;
    await worker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '0' });
    const { data } = await worker.recognize(canvas, { rotateAuto: true }, { blocks: true, text: false });
    const lines = rows(data.blocks);
    window.lastScan = lines;                     // for the tests
    return understand(lines);
  } catch (e) { console.error(e); throw Error('Couldn’t read that picture. Try another one.'); }
  finally { signal?.removeEventListener('abort', stop); stop(); }
};
}

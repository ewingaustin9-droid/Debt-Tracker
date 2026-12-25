// Reads a photo of a receipt, or a screenshot of a note, on the phone itself.
// Free: no account, no key, and the picture never leaves the device.
// readPicture(blob, {signal, onProgress}) -> {readable, kind, store, items: [{name, price, taxable}], tax, other, total}
{
const base = new URL('vendor/ocr/', document.baseURI).href;

/* ---------- Picture to lines of text ---------- */

const open = async blob => {
  const img = new Image(), url = URL.createObjectURL(blob);
  try { img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); }
};

// Draws one part of the picture, straightened, then evens out shadows and makes the text dark on light.
// box = {x, y, w, h, tilt}: x, y, w and h are measured after turning the picture by -tilt.
function draw(img, box, k, soft = 0) {
  k = Math.min(k, 3400 / Math.max(box.w, box.h), Math.sqrt(9e6 / (box.w * box.h)));
  const c = document.createElement('canvas'), w = c.width = Math.max(1, Math.round(box.w * k)), h = c.height = Math.max(1, Math.round(box.h * k));
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  x.scale(k, k); x.translate(-box.x, -box.y); x.rotate(-box.tilt); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, w, h), p = d.data; let g = new Float32Array(w * h);
  const hist = new Uint32Array(256);
  for (let i = 0; i < g.length; i++) hist[(g[i] = (p[i * 4] * 299 + p[i * 4 + 1] * 587 + p[i * 4 + 2] * 114) / 1000) | 0]++;
  let half = 0, mid = 0; while ((half += hist[mid]) < g.length / 2) mid++;
  // Light text on dark means a dark-mode screenshot: mostly one flat dark tone. A dim photo is never that even.
  const mode = hist.indexOf(Math.max(...hist)), flat = hist.slice(Math.max(0, mode - 6), mode + 7).reduce((a, b) => a + b, 0) / g.length;
  if (mid < 110 && flat > .5) for (let i = 0; i < g.length; i++) g[i] = 255 - g[i];
  const mean = (src, r) => {                     // average brightness around each spot
    const sum = new Float64Array((w + 1) * (h + 1)), out = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0, row = 0; i < w; i++) sum[(j + 1) * (w + 1) + i + 1] = sum[j * (w + 1) + i + 1] + (row += src[j * w + i]);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const a = Math.max(0, i - r), b = Math.min(w, i + r + 1), t = Math.max(0, j - r), u = Math.min(h, j + r + 1);
      out[j * w + i] = (sum[u * (w + 1) + b] - sum[t * (w + 1) + b] - sum[u * (w + 1) + a] + sum[t * (w + 1) + a]) / ((b - a) * (u - t));
    }
    return out;
  };
  const around = mean(g, Math.round(Math.max(w, h) / 40));
  if (soft) g = mean(g, soft);                   // joins the dots of a dot-matrix or thermal print
  for (let i = 0; i < g.length; i++) p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = Math.min(255, Math.max(0, (g[i] / (around[i] || 1) - .45) * 460));
  x.putImageData(d, 0, 0);
  return { canvas: c, k };
}

let lib;
const load = () => lib ||= new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = base + 'tesseract.min.js';
  s.onload = ok; s.onerror = () => { lib = null; no(Error('The scanner didn’t load. Check your connection and try again.')); };
  document.head.append(s);
});

const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
const PRICE = /\d[.,]\d{2}\D?$/;

// Words that sit at the same height belong to one line, even when a wide gap separates name and price.
function rows(words) {
  const tall = median(words.map(w => w.h)) || 1, out = [];
  for (const w of words.sort((a, b) => a.y - b.y)) {
    const row = out.find(r => Math.abs(r.y - w.y) < tall * .6);
    if (row) { row.words.push(w); row.y += (w.y - row.y) / row.words.length; } else out.push({ y: w.y, words: [w] });
  }
  return out.map(r => ({ y: r.y, words: r.words.sort((a, b) => a.x - b.x), text: r.words.map(w => w.text).join(' '), conf: r.words.reduce((t, w) => t + w.conf, 0) / r.words.length }));
}

// Where the text is: leaves out the table, the hand and other papers around a receipt.
function locate(img, words) {
  const whole = { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight, tilt: 0, tall: 0 };
  const good = words.filter(w => w.conf > 55 && /[a-z0-9]{2}/i.test(w.text));
  if (good.length < 3) return whole;
  whole.tall = median(good.map(w => w.h));
  // The tilt is the angle at which the most words line up in rows.
  let tilt = 0, top1 = 0; const some = good.slice(0, 250);
  for (let a = -10; a <= 10; a += .25) {
    const t = Math.tan(a * Math.PI / 180), y = some.map(w => w.y - (w.x + w.w / 2) * t); let score = 0;
    for (let i = 0; i < y.length; i++) for (let j = i + 1; j < y.length; j++) { const d = (y[i] - y[j]) / (whole.tall * .2); if (d < 3 && d > -3) score += Math.exp(-d * d) * Math.min(20, Math.abs(some[i].x - some[j].x) / whole.tall); }
    if (score > top1 * 1.001) { top1 = score; tilt = a * Math.PI / 180; }
  }
  const cos = Math.cos(tilt), sin = Math.sin(tilt), pad = whole.tall * 1.6;
  const turned = good.map(w => { const cx = w.x + w.w / 2, cy = w.y; return { ...w, x: cx * cos + cy * sin - w.w / 2, y: cy * cos - cx * sin }; });
  const priced = rows(turned.slice()).filter(r => r.words.some(w => PRICE.test(w.text)));
  if (priced.length < 3) return whole;
  const real = priced.flatMap(r => r.words.filter(w => w.conf > 75 && /[a-z]{3}|\d[.,]\d{2}/i.test(w.text)));
  if (real.length < 5) return whole;
  const y0 = Math.min(...priced.map(r => r.y)) - pad, y1 = Math.max(...priced.map(r => r.y)) + pad;
  real.push(...turned.filter(w => w.conf > 80 && w.y > y0 && w.y < y1 && /^[a-z]{3,}$/i.test(w.text)));   // names that a slant cut off from their price
  const left = Math.min(...real.map(w => w.x)) - pad * 2, right = Math.max(...real.map(w => w.x + w.w)) + pad;
  const inside = turned.filter(w => w.x > left && w.x + w.w < right);
  const top = Math.min(...inside.map(w => w.y)) - pad, bottom = Math.max(...inside.map(w => w.y)) + pad;
  return { x: left, y: top, w: right - left, h: bottom - top, tilt, tall: whole.tall };
}

/* ---------- Lines of text to items, tax and total ---------- */

const CENTS = /(^|\s|[$S§(:-])([-−–~]?)\s?[$S§]?\s?(\d{1,3}(?:,\d{3})+|\d{1,6})\s?[.,]\s?(\d{2})\s?([-−–)]?)(?=$|[^\d%.,])/g;
const AFTER = /(^|\s)([-−–]?)(\d{1,3}(?:,\d{3})+|\d{1,6})\s?\$(?!\s?\d)/g;                       // "80$ soccer"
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
  for (const re of loose ? [CENTS, DOLLARS, AFTER] : [CENTS]) {
    re.lastIndex = 0;
    while ((m = re.exec(line))) {
      const cents = re === CENTS, v = cents ? num(m[3]) + m[4] / 100 : num(m[re === AFTER ? 3 : 2]);
      last = { value: v, minus: !!(cents ? m[2] || (m[5] && m[5] !== ')') || (m[1] === '(' && m[5] === ')') : m[re === AFTER ? 2 : 1]), at: m.index + (cents ? m[1].replace('-', '').length : 0), end: m.index + m[0].length };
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
  const loose = note && (lines.some(l => /\$\s?\d|\d\s?\$/.test(l)) || cents > 1 ? true : 'bare');
  const items = [], totals = []; let store = '', pending = '', sub = 0, subAt = 0, tax = 0, bigTax = 0, other = 0, done = false;
  lines.forEach((line, n) => {
    if (note && (TIME.test(line) || DATE.test(line) || /^\W*(notes?|done|all icloud|icloud)\W*$/i.test(line))) return;
    const a = amount(line, loose), low = plain(line);
    if (!a) {
      const t = name(line);
      if (!store && !items.length && n < 6 && (note ? (t.match(/[a-z]/gi) || []).length > 2 : /[a-z]{4}|^[A-Z&'. -]{2,}$/.test(t.replace(/[A-Z]{4,}/g, 'aaaa').replace(/[A-Z](?=[a-z]{3})/g, 'a')) && !/server|cashier|table|invoice|receipt|order/i.test(t)) && !TIME.test(line) && !DATE.test(line)) store = t;
      else pending = TIME.test(line) || DATE.test(line) || /\d{3}[-. )]+\d{3}[-. ]\d{4}/.test(line) ? '' : t;
      return;
    }
    let label = name(line.slice(0, a.at)); const after = line.slice(a.end).trim();
    if (note && label.length < 2) label = name(after);
    if (!note) label = label.replace(/^\S{1,2}\s+(?=\d{1,2}\s+[a-z]{3})/i, '').replace(/^[a-z]\s+(?=[A-Z][a-z])/, '').replace(/(\d)\$(?=\s|$)/g, '$1%').replace(/^(?:[1iIl|\]]\s+)+(?=\S*[a-z0-9])/i, '');        // a count of one, or a crease
    const keep = pending; pending = '';
    if (SUB.test(low)) { sub = a.value; subAt = items.length; return; }
    if (TAX.test(low) && !NOTTAX.test(low) && !(TOTAL.test(low) && /incl/.test(low))) { if (TOTAL.test(low)) bigTax = a.value; else tax += a.value; return; }
    if ((TOTAL.test(low) && !NOTTOTAL.test(low)) || (note && /^(i |you )?owe[ds]?$/i.test(label))) { totals.push(a.value); done = !note; return; }
    if (SAVED.test(low) || (!note && TOTAL.test(low))) return;
    if (!note && EXTRA.test(low) && !/%.*%/.test(low)) { if (!done || !totals.length) { other += a.value; } return; }
    if (note && PAID.test(low) && !PAIDFOR.test(low)) { other -= a.value; return; }
    if (done || (!note && TENDER.test(low))) return;
    if (OFF.test(low) || (a.minus && !note)) { if (!note && items.length && !OFF.test(low)) items[items.length - 1].price = Math.round((items[items.length - 1].price - a.value) * 100) / 100; else other -= a.value; return; }
    if (!note && /@/.test(line) && line.slice(0, a.at).trim().endsWith('@')) { pending = keep; return; }   // "2 @ 3.49": the price of one, not the line
    if (/@/.test(label) || (label.match(/[a-z]/gi) || []).length < 2) label = keep || label.replace(/.*@.*/, '');
    if (!a.value || (label.match(/[a-z]/gi) || []).length < 2 && !note) { if (a.value && label) label = 'Item'; else if (!a.value) return; }
    items.push({ name: label || 'Item', price: a.value, flag: (/^[A-Z]{1,2}\b/.exec(after) || [''])[0] });
  });
  const yes = items.some(i => /^(T|TX|X|A)$/.test(i.flag)), no = items.some(i => /^(F|N|NF|O|E|B)$/.test(i.flag));
  // A subtotal or total whose word was unreadable still gives itself away: it equals everything above it.
  if (!note) {
    const same = (a, b) => Math.abs(a - b) < .005, upTo = n => items.slice(0, n).reduce((t, i) => t + i.price, 0), t = bigTax || tax;
    if (!totals.length) {
      const n = items.findIndex((i, n) => n > 1 && n >= subAt && same(i.price, upTo(sub ? subAt : n) + t + other));
      if (n > 0) totals.push(items.splice(n)[0].price);
    }
    if (subAt) items.length = Math.min(items.length, subAt);       // below the subtotal come only taxes, fees and the total
    if (!sub) { const n = items.findIndex((i, n) => n > 1 && same(i.price, upTo(n))); if (n > 0) sub = items.splice(n, 1)[0].price; }
  }
  const cent = v => Math.round(v * 100) / 100, sum = items.reduce((t, i) => t + i.price, 0) + (bigTax || tax) + other;
  const total = totals.length ? (note ? totals[totals.length - 1] : Math.max(...totals)) : sub ? cent(sub + (bigTax || tax) + Math.max(0, other)) : 0;
  return {
    readable: items.length > 0 || total > 0, kind: note ? 'note' : 'receipt', store: store.slice(0, 60),
    items: items.map(i => ({ name: i.name, price: cent(i.price), taxable: yes ? /^(T|TX|X|A)$/.test(i.flag) : no ? !/^(F|N|NF|O|E|B)$/.test(i.flag) : true })),
    tax: cent(bigTax || tax), other: cent(other), total,
    adds: items.length > 0 && total > 0 && Math.abs(sum - total) < .005
  };
}

/* ---------- Several looks at the same lines ---------- */

// looks = the lines of each reading. Takes what most readings agree on; if that doesn't add up to the
// printed total, tries the other readings of the doubtful lines until it does.
const common = all => {                          // the wording most readings share, then the clearest one
  const same = r => all.filter(x => x.text.toLowerCase() === r.text.toLowerCase()).length;
  return all.slice().sort((a, b) => same(b) - same(a) || b.conf - a.conf)[0].text;
};
function agree(looks, tall) {
  const slots = [];
  looks.forEach((rows, n) => rows.forEach(r => {
    const s = slots.find(s => Math.abs(s.y - r.y) < tall * .6 && !s.seen.some(x => x.n === n));
    if (s) { s.seen.push({ ...r, n }); s.y = median(s.seen.map(x => x.y)); } else slots.push({ y: r.y, seen: [{ ...r, n }] });
  }));
  slots.sort((a, b) => a.y - b.y);
  for (const s of slots) {
    const by = new Map();
    for (const r of s.seen) { const v = amount(r.text, true)?.value ?? 'none'; by.has(v) ? by.get(v).push(r) : by.set(v, [r]); }
    s.ways = [...by].map(([v, all]) => ({ votes: all.length + (v === 'none' ? -.5 : 0), conf: Math.max(...all.map(r => r.conf)), text: common(all) })).sort((a, b) => b.votes - a.votes || b.conf - a.conf);
    if (looks.length > 2 && s.seen.length === 1) s.ways.unshift({ text: '' });   // only one look saw it: likely a smudge
  }
  const pick = slots.map(() => 0), make = () => understand(slots.map((s, i) => s.ways[pick[i]].text));
  const first = make(); if (first.adds) return first;
  const doubt = slots.flatMap((s, i) => s.ways.slice(1).map((_, w) => [i, w + 1])); let tries = 0, found = null;
  const search = (from, left) => {
    for (let d = from; d < doubt.length && !found && tries < 1500; d++) {
      const [i, w] = doubt[d]; if (pick[i]) continue;
      pick[i] = w; tries++;
      const r = make(); if (r.adds) found = r; else if (left > 1) search(d + 1, left - 1);
      pick[i] = 0;
    }
  };
  for (let depth = 1; depth <= 3 && !found; depth++) search(0, depth);
  return found || first;
}

window.readPicture = async (blob, { signal, onProgress = () => {} } = {}) => {
  const [img] = await Promise.all([open(blob), load()]);
  let worker, step = 0; const steps = 5;
  const stop = () => worker?.terminate();
  signal?.addEventListener('abort', stop);
  try {
    worker = await Tesseract.createWorker('eng', 1, {
      workerPath: base + 'worker.min.js', corePath: base + 'tesseract-core-simd-lstm.wasm.js', langPath: base.replace(/\/$/, ''),
      logger: m => m.status === 'recognizing text' && onProgress(Math.min(1, (step + m.progress) / steps)), errorHandler: () => {}
    });
    if (signal?.aborted) return null;
    const look = async (box, k, soft, first) => {
      const pic = draw(img, box, k, soft); k = pic.k;
      await worker.setParameters({ tessedit_pageseg_mode: '6', tessedit_char_blacklist: first ? '' : '%' });   // "$" is easily taken for "%"
      const { data } = await worker.recognize(pic.canvas, {}, { blocks: true, text: false }); step++;
      return (data.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => l.words))).filter(w => w.text.trim() && (w.confidence > 15 || /\d/.test(w.text)))
        .map(w => ({ text: w.text, conf: w.confidence, x: w.bbox.x0 / k, y: (w.bbox.y0 + w.bbox.y1) / 2 / k, w: (w.bbox.x1 - w.bbox.x0) / k, h: (w.bbox.y1 - w.bbox.y0) / k }));
    };
    const W = img.naturalWidth, H = img.naturalHeight, whole = { x: 0, y: 0, w: W, h: H, tilt: 0 };
    const box = locate(img, await look(whole, Math.min(1.5, 2200 / Math.max(W, H)), 0, true));
    const tall = box.tall || 30, looks = []; let best = null, last = '';
    for (const [size, soft] of [[32, 0], [40, 1], [27, 0], [50, 2]]) {
      looks.push(rows(await look(box, Math.min(3, size / tall), soft)));
      best = agree(looks, tall);
      const now = JSON.stringify([best.items.map(i => i.price), best.total, best.tax]);
      if (best.adds && looks.length > 1) break;      // the arithmetic proves it
      if (best.kind === 'note' && looks.length > 1 && now === last && !best.total) break;     // no total to check: two looks agree
      last = now;
    }
    window.lastScan = looks.map(l => l.map(r => r.text));      // for the tests
    return best;
  } catch (e) { if (signal?.aborted) return null; console.error(e); throw Error('Couldn’t read that picture. Try another one.'); }
  finally { signal?.removeEventListener('abort', stop); stop(); }
};
}

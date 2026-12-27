// Convierte la exportación CSV de Goodreads en fichas de la app.
import { stripHtml, cleanIsbn } from './epub.js';
export function csv(s) {
  const rows = []; let r = [], f = '', q = false; s = s.replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { r.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; r.push(f); rows.push(r); r = []; f = ''; } else f += c;
  }
  if (f || r.length) { r.push(f); rows.push(r); }
  return rows.filter(r => r.length > 1);
}
const fecha = s => { const m = (s || '').match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/); return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : ''; };
const FIX = { read: 'terminado', 'currently-reading': 'leyendo', 'to-read': 'pendiente' };
export function parse(text) {
  const [head, ...rows] = csv(text), ix = {}; (head || []).forEach((h, i) => { ix[h.trim()] = i; });
  if (ix.Title == null || ix['Exclusive Shelf'] == null) throw new Error('Este archivo no es una exportación de Goodreads.');
  return rows.map(r => {
    const g = k => (r[ix[k]] || '').trim(), shelf = g('Exclusive Shelf'), bind = g('Binding');
    let title = g('Title').replace(/\s+/g, ' '), series = '', seriesIndex = '';
    const m = title.match(/^(.+?)\s*\(([^()]+?),?\s*#(\d+(?:\.\d+)?)[^()]*\)$/); if (m) [, title, series, seriesIndex] = m;
    const format = /audi[ob]|audible/i.test(bind) ? 'audio' : /kindle|e-?book|nook/i.test(bind) ? 'ebook' : 'fisico';
    const status = FIX[shelf] || (/abandon|dnf|not-finish|sin-terminar/i.test(shelf) ? 'abandonado' : /paus|hold/i.test(shelf) ? 'pausado' : 'pendiente');
    const done = status === 'terminado', added = fecha(g('Date Added'));
    return {
      id: 'gr-' + (g('Book Id') || title), title, series, seriesIndex, format, status, pct: done ? 100 : 0,
      author: [g('Author'), g('Additional Authors')].filter(Boolean).join(', ').replace(/\s+/g, ' '), isbn: cleanIsbn(g('ISBN13')) || cleanIsbn(g('ISBN')),
      publisher: g('Publisher'), pages: format === 'audio' ? 0 : parseInt(g('Number of Pages')) || 0, published: g('Year Published') || g('Original Publication Year'), firstYear: g('Original Publication Year'),
      rating: Math.min(5, parseInt(g('My Rating')) || 0), review: stripHtml(g('My Review')), started: '', finished: done ? fecha(g('Date Read')) : '',
      subjects: g('Bookshelves').split(',').map(s => s.trim()).filter(s => s && s !== shelf && !FIX[s]).map(s => s.replace(/-/g, ' ')),
      quotes: [], added: added ? new Date(added + 'T12:00:00').getTime() : Date.now()
    };
  }).filter(b => b.title);
}

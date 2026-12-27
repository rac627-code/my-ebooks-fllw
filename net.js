// Datos de libros (Open Library, Google Books) y sincronización por Gist privado.
import { S, dump, merge, setSet } from './db.js';
import { stripHtml, cleanIsbn } from './epub.js';
const LANG = { spa: 'es', eng: 'en', fre: 'fr', ger: 'de', ita: 'it', por: 'pt', cat: 'ca', jpn: 'ja', rus: 'ru', lat: 'la', glg: 'gl', baq: 'eu' };
const l2 = c => LANG[c] || c || '';
async function j(url, opt) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 15000);
  try { const r = await fetch(url, { ...opt, signal: c.signal }); if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status }); return await r.json(); }
  finally { clearTimeout(t); }
}
// Solo español: se descartan ediciones, sinopsis y géneros en otros idiomas.
const cnt = (s, w) => (s.toLowerCase().match(new RegExp(`(?<![\\p{L}])(${w})(?![\\p{L}])`, 'gu')) || []).length;
export const enEsp = s => !s ? '' : cnt(s, 'el|la|los|las|de|del|que|en|un|una|por|con|su|se|y|es') > 1.5 * cnt(s, 'the|of|and|to|in|is|his|her|with|for|et|les|des|dans|est|il|che|di|della|und|der|die|uma|não|os|em') ? s : '';
const GEN = { fiction: 'Ficción', novel: 'Novela', novela: 'Novela', 'fantasy fiction': 'Fantasía', fantasy: 'Fantasía', 'science fiction': 'Ciencia ficción', horror: 'Terror', 'horror tales': 'Terror', 'horror stories': 'Terror', mystery: 'Misterio', 'detective and mystery stories': 'Misterio', thriller: 'Suspenso', thrillers: 'Suspenso', suspense: 'Suspenso', romance: 'Romance', 'love stories': 'Romance', history: 'Historia', 'historical fiction': 'Novela histórica', biography: 'Biografía', 'biography & autobiography': 'Biografía', autobiography: 'Autobiografía', poetry: 'Poesía', drama: 'Teatro', philosophy: 'Filosofía', psychology: 'Psicología', 'self-help': 'Desarrollo personal', religion: 'Religión', 'juvenile fiction': 'Juvenil', 'young adult fiction': 'Juvenil', "children's fiction": 'Infantil', 'short stories': 'Cuentos', essays: 'Ensayo', 'classic literature': 'Clásicos', classics: 'Clásicos', adventure: 'Aventuras', 'adventure stories': 'Aventuras', 'adventure and adventurers': 'Aventuras', 'magic realism (literature)': 'Realismo mágico', 'business & economics': 'Economía y negocios', science: 'Ciencia', cooking: 'Cocina', travel: 'Viajes', art: 'Arte', 'political science': 'Política', 'literary criticism': 'Crítica literaria', 'spanish literature': 'Literatura española', 'latin american literature': 'Literatura latinoamericana', 'comics & graphic novels': 'Cómic', humor: 'Humor', politics: 'Política', education: 'Educación' };
const gen = l => [...new Set((l || []).map(x => GEN[x.toLowerCase().replace(/, (general|fiction)$/, '').trim()] || (/[áéíóúñ]/i.test(x) ? x : '')).filter(Boolean))].slice(0, 5);
const cov = (id, z) => id > 0 ? `https://covers.openlibrary.org/b/id/${id}-${z}.jpg` : '';
const pick = (l, isbn) => (l || []).find(x => x === isbn) || (l || []).find(x => x.length === 13) || (l || [])[0] || '';

async function openLibrary(q) {
  const isbn = /^[\d\sXx-]{10,17}$/.test(q) ? cleanIsbn(q) : '';
  const f = 'key,title,author_name,first_publish_year,cover_i,number_of_pages_median,subject,editions,editions.key,editions.title,editions.isbn,editions.publisher,editions.publish_date,editions.cover_i,editions.language';
  const d = await j(`https://openlibrary.org/search.json?q=${encodeURIComponent(isbn ? 'isbn:' + isbn : q + ' language:spa')}&fields=${f}&lang=es&limit=20`);
  return (d.docs || []).filter(w => { const x = w.editions?.docs?.[0]?.language; return !x?.length || x.includes('spa'); }).map(w => {
    const e = w.editions?.docs?.[0] || {}, c = e.cover_i > 0 ? e.cover_i : w.cover_i, one = x => Array.isArray(x) ? x[0] : x;
    return { src: 'Open Library', work: w.key, ed: e.key, title: e.title || w.title || '', author: (w.author_name || []).slice(0, 3).join(', '),
      published: String(one(e.publish_date) || w.first_publish_year || ''), firstYear: w.first_publish_year || '', isbn: isbn || pick(e.isbn),
      publisher: one(e.publisher) || '', language: 'es', pages: w.number_of_pages_median || 0, subjects: gen(w.subject), coverUrl: cov(c, 'L'), small: cov(c, 'M'), synopsis: '' };
  });
}
async function google(q, key) {
  const isbn = /^[\d\sXx-]{10,17}$/.test(q) ? cleanIsbn(q) : '';
  const d = await j(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(isbn ? 'isbn:' + isbn : q)}&langRestrict=es&maxResults=20&printType=books&key=${encodeURIComponent(key)}`);
  return (d.items || []).filter(x => !x.volumeInfo?.language || x.volumeInfo.language === 'es').map(({ volumeInfo: v = {} }) => {
    const im = (v.imageLinks?.thumbnail || '').replace('http:', 'https:').replace('&edge=curl', '');
    return { src: 'Google Books', title: [v.title, v.subtitle].filter(Boolean).join(': '), author: (v.authors || []).join(', '), published: v.publishedDate || '',
      isbn: isbn || pick((v.industryIdentifiers || []).map(x => x.identifier)), publisher: v.publisher || '', language: 'es', pages: v.pageCount || 0,
      subjects: gen(v.categories), coverUrl: im, small: im, synopsis: enEsp(stripHtml(v.description)) };
  });
}
export async function testKey(k) {
  try { const l = await google('don quijote', k); return l.length ? '' : 'Google respondió, pero sin resultados. Espera unos minutos y prueba otra vez.'; }
  catch (e) { return e.status === 400 ? 'Google no reconoce esa clave. Cópiala otra vez completa.' : e.status === 403 ? 'Google rechazó la clave. Revisa que Books API esté habilitada y que las restricciones permitan esta dirección.' : e.status === 429 ? 'Se agotó el cupo de hoy de esta clave.' : 'No se pudo conectar con Google. Inténtalo en un momento.'; }
}
const nm = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Busca un libro ya registrado; sin ISBN exige que coincidan título y apellido para no mezclar fichas.
export async function lookup(b) {
  const same = r => { const x = nm(r.title), y = nm(b.title), ap = nm(b.author.split(',')[0]).split(' ').pop(); return x && y && (x.startsWith(y) || y.startsWith(x)) && (!ap || nm(r.author).includes(ap)); };
  let hit = null, extra = null;
  if (b.isbn) { const l = (await search(b.isbn)).list; hit = l[0]; extra = l.find(x => x !== hit); }
  if (!hit || !(hit.coverUrl || extra?.coverUrl)) { const l = (await search(`${b.title} ${b.author.split(',')[0]}`)).list.filter(same); hit ||= l[0]; extra ||= l.find(x => x.coverUrl); }
  if (!hit) return null;
  hit = await details(hit); if (extra && !hit.synopsis) extra = await details(extra);
  return { ...hit, coverUrl: hit.coverUrl || extra?.coverUrl || '', synopsis: hit.synopsis || extra?.synopsis || '' };
}
// Portadas posibles para un libro: primero ediciones en español, luego otras. Solo direcciones de imagen; se muestran desde su origen.
export async function coverOptions(b, q) {
  const text = q || [b.title.split(/[:(]/)[0].trim(), b.author.split(',')[0]].join(' ').trim(), es = [], otras = [], add = (l, url, small, t) => { if (url && ![...es, ...otras].some(x => x.url === url)) l.push({ url, small: small || url, t: t || '' }); };
  const [s, g, any] = await Promise.allSettled([search(text), b.isbn && !q ? search(b.isbn) : null, j(`https://openlibrary.org/search.json?q=${encodeURIComponent(text)}&fields=key,title,author_name,cover_i&limit=12`)]);
  if (s.status === 'rejected' && any.status === 'rejected') throw s.reason;
  for (const r of [...(g.value?.list || []), ...(s.value?.list || [])]) add(es, r.coverUrl, r.small, [r.title, r.publisher].filter(Boolean).join(', '));
  if (b.isbn && !q) { add(es, `https://covers.openlibrary.org/b/isbn/${b.isbn}-L.jpg?default=false`, `https://covers.openlibrary.org/b/isbn/${b.isbn}-M.jpg?default=false`, 'Tu edición'); add(es, `https://books.google.com/books/content?vid=ISBN${b.isbn}&printsec=frontcover&img=1&zoom=1`, '', 'Tu edición, Google'); }
  const works = [...new Set([...(s.value?.list || []).map(r => r.work), ...(any.value?.docs || []).map(d => d.key)].filter(Boolean))].slice(0, 2);
  for (const e of await Promise.allSettled(works.map(w => j(`https://openlibrary.org${w}/editions.json?limit=100`)))) for (const x of e.value?.entries || []) for (const c of (x.covers || []).slice(0, 1)) if (c > 0) add((x.languages || []).some(l => l.key === '/languages/spa') ? es : otras, cov(c, 'L'), cov(c, 'M'), [x.title, x.publishers?.[0]].filter(Boolean).join(', '));
  for (const d of any.value?.docs || []) add(otras, cov(d.cover_i, 'L'), cov(d.cover_i, 'M'), d.title);
  return { es: es.slice(0, 24), otras: otras.slice(0, 18) };
}
export async function search(q) {
  const jobs = [openLibrary(q)]; if (S.set.gkey) jobs.push(google(q, S.set.gkey));
  const r = await Promise.allSettled(jobs);
  if (r.every(x => x.status === 'rejected')) throw r[0].reason;
  const a = r[0].value || [], b = r[1]?.value || [], out = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) { if (b[i]) out.push(b[i]); if (a[i]) out.push(a[i]); }
  return { list: out, warn: r[1]?.status === 'rejected' ? 'Google Books no respondió; revisa la clave en Ajustes.' : '' };
}
// Open Library reparte la ficha: la sinopsis está en la obra y las páginas en la edición.
export async function details(r) {
  if (r.src !== 'Open Library') return r;
  const [w, e] = await Promise.allSettled([r.work ? j(`https://openlibrary.org${r.work}.json`) : null, r.ed ? j(`https://openlibrary.org${r.ed}.json`) : null]);
  const wv = w.value || {}, ev = e.value || {}, tx = x => typeof x === 'string' ? x : x?.value || '';
  return { ...r, synopsis: enEsp(stripHtml(tx(ev.description))) || enEsp(stripHtml(tx(wv.description))), pages: ev.number_of_pages || r.pages, published: ev.publish_date || r.published,
    publisher: ev.publishers?.[0] || r.publisher, isbn: r.isbn || ev.isbn_13?.[0] || ev.isbn_10?.[0] || '' };
}
export async function fetchCover(url) {
  const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status);
  const b = await r.blob(); if (!b.type.startsWith('image/') || b.size < 1000) throw new Error('sin portada'); return b;
}

// ---- Sincronización ----
const gh = (p, o = {}) => j('https://api.github.com' + p, { ...o, cache: 'no-store', headers: { Authorization: 'Bearer ' + S.set.token, Accept: 'application/vnd.github+json' } });
const NAME = 'lectura-sync.json'; let busy = null;
export function sync() { return busy ||= run().finally(() => { busy = null; }); }
async function run() {
  if (!S.set.token) throw new Error('Falta el token.');
  try {
    let id = S.set.gistId;
    if (!id) for (let p = 1; p < 6 && !id; p++) { const l = await gh(`/gists?per_page=100&page=${p}`); id = l.find(g => g.files[NAME])?.id; if (l.length < 100) break; }
    let remote = null;
    if (id) {
      const f = (await gh('/gists/' + id)).files[NAME];
      if (f) { remote = f.truncated ? await (await fetch(f.raw_url, { cache: 'no-store' })).text() : f.content; await merge(JSON.parse(remote)); }
    }
    const body = JSON.stringify(dump());
    if (!id) id = (await gh('/gists', { method: 'POST', body: JSON.stringify({ description: 'Lectura: datos sincronizados', public: false, files: { [NAME]: { content: body } } }) })).id;
    else if (body !== remote) await gh('/gists/' + id, { method: 'PATCH', body: JSON.stringify({ files: { [NAME]: { content: body } } }) });
    await setSet({ gistId: id, lastSync: Date.now() });
  } catch (e) {
    if (e.status === 401 || e.status === 403) throw new Error('GitHub rechazó el token. Revisa que tenga el permiso «gist».');
    if (e.status === 404) { await setSet({ gistId: '' }); throw new Error('No se encontró el archivo de sincronización. Inténtalo otra vez.'); }
    throw e.message?.startsWith('El archivo') ? e : new Error('No se pudo sincronizar. Revisa tu conexión.');
  }
}

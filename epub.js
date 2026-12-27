// Leer y modificar archivos ePub (2 y 3) sin salir del navegador.
const DC = 'http://purl.org/dc/elements/1.1/', OPF = 'http://www.idpf.org/2007/opf';
const xml = (s, t = 'application/xml') => new DOMParser().parseFromString(s, t);
const ta = document.createElement('textarea');
const fixEnt = s => s.replace(/&(?!(?:amp|lt|gt|quot|apos);)([a-zA-Z][a-zA-Z0-9]*);/g, m => { ta.innerHTML = m; return ta.value === m ? '' : ta.value; });
const byTag = (el, n) => [...el.getElementsByTagNameNS('*', n)];
export const resolve = (base, href) => {
  try { const u = new URL(href, 'http://e/' + base.split('/').map(encodeURIComponent).join('/')); return u.host === 'e' ? decodeURIComponent(u.pathname.slice(1)) : null; } catch { return null; }
};

export async function openEpub(blob) {
  let zip;
  try { zip = await JSZip.loadAsync(blob); } catch { throw new Error('No se pudo abrir el archivo: no parece un ePub válido.'); }
  const txt = async p => { const f = zip.file(p); return f ? (await f.async('string')).replace(/^\uFEFF/, '') : null; };
  const cont = await txt('META-INF/container.xml');
  const opfPath = cont && byTag(xml(cont), 'rootfile')[0]?.getAttribute('full-path');
  const src = opfPath && await txt(opfPath);
  if (!src) throw new Error('El ePub está incompleto: falta su ficha interna (OPF).');
  const opf = xml(fixEnt(src));
  if (opf.querySelector('parsererror')) throw new Error('La ficha interna del ePub tiene errores y no se puede leer.');
  const enc = await txt('META-INF/encryption.xml');
  const drm = !!zip.file('META-INF/rights.xml') || (enc && byTag(xml(enc), 'EncryptionMethod').some(m => !/font|obfuscation/i.test(m.getAttribute('Algorithm') || '')));
  const items = byTag(byTag(opf, 'manifest')[0] || opf, 'item').map(el => ({
    el, id: el.getAttribute('id'), href: el.getAttribute('href') || '', type: el.getAttribute('media-type') || '',
    props: el.getAttribute('properties') || '', path: resolve(opfPath, el.getAttribute('href') || '')
  }));
  const e = { zip, txt, opf, opfPath, items, drm, v3: (opf.documentElement.getAttribute('version') || '').startsWith('3') };
  e.md = byTag(opf, 'metadata')[0];
  if (!e.md) throw new Error('El ePub no contiene metadatos.');
  e.spine = byTag(opf, 'itemref').filter(r => r.getAttribute('linear') !== 'no')
    .map(r => items.find(i => i.id === r.getAttribute('idref'))).filter(i => i && zip.file(i.path));
  if (!e.spine.length) e.spine = items.filter(i => /xhtml|html/.test(i.type) && zip.file(i.path));
  return e;
}
const dc = (e, n) => [...e.md.getElementsByTagNameNS(DC, n)];
const metaN = (e, n) => byTag(e.md, 'meta').find(m => m.getAttribute('name') === n);
export const cleanIsbn = s => { const m = String(s || '').replace(/[\s-]/g, '').match(/(97[89]\d{10}|\d{9}[\dXx])(?!\d)/); return m ? m[1].toUpperCase() : ''; };
const isIsbn = x => /isbn/i.test(x.textContent + (x.getAttributeNS(OPF, 'scheme') || '')) || /^97[89]\d{10}$/.test(x.textContent.replace(/[\s-]/g, ''));
export const stripHtml = s => { const d = new DOMParser().parseFromString(String(s || '').replace(/<(br|\/p|\/div)[^>]*>/gi, '\n'), 'text/html'); return d.body.textContent.replace(/\n{3,}/g, '\n\n').trim(); };

export function readMeta(e) {
  const t = n => dc(e, n)[0]?.textContent.trim() || '';
  const dates = dc(e, 'date'), pub = dates.find(d => /publication/i.test(d.getAttributeNS(OPF, 'event') || '')) || dates[0];
  const coll = byTag(e.md, 'meta').find(m => m.getAttribute('property') === 'belongs-to-collection');
  const pos = byTag(e.md, 'meta').find(m => m.getAttribute('property') === 'group-position');
  return {
    title: t('title'), author: dc(e, 'creator').map(c => c.textContent.trim().replace(/^([^,]+),\s*([^,]+)$/, '$2 $1')).filter(Boolean).join(', '),
    publisher: t('publisher'), language: t('language'), published: (pub?.textContent.trim() || '').replace(/T.*$/, ''),
    synopsis: stripHtml(t('description')), isbn: cleanIsbn(dc(e, 'identifier').find(isIsbn)?.textContent),
    subjects: dc(e, 'subject').map(s => s.textContent.trim()).filter(Boolean),
    series: metaN(e, 'calibre:series')?.getAttribute('content') || coll?.textContent.trim() || '',
    seriesIndex: metaN(e, 'calibre:series_index')?.getAttribute('content') || pos?.textContent.trim() || ''
  };
}
function coverItem(e) {
  let i = e.items.find(i => /\bcover-image\b/.test(i.props));
  const c = metaN(e, 'cover')?.getAttribute('content');
  if (!i && c) i = e.items.find(x => x.id === c) || e.items.find(x => x.href === c);
  if (i && !/^image\//.test(i.type)) i = null;
  return i || e.items.find(x => /^image\//.test(x.type) && /cover|portada/i.test(x.id + x.href));
}
export async function coverBlob(e) {
  const i = coverItem(e), f = i && e.zip.file(i.path);
  return f ? new Blob([await f.async('uint8array')], { type: i.type }) : null;
}
export async function toImage(blob, type = 'image/jpeg', max = 1600, q = .88) {
  const url = URL.createObjectURL(blob);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const k = Math.min(1, max / Math.max(im.naturalWidth || max, im.naturalHeight || max));
    const c = document.createElement('canvas'); c.width = Math.round((im.naturalWidth || 600) * k); c.height = Math.round((im.naturalHeight || 900) * k);
    const x = c.getContext('2d'); if (type === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
    x.drawImage(im, 0, 0, c.width, c.height);
    return { blob: await new Promise(r => c.toBlob(r, type, q)), url: c.toDataURL('image/jpeg', q) };
  } finally { URL.revokeObjectURL(url); }
}
export const thumb = async b => (await toImage(b, 'image/jpeg', 420, .72)).url;

export async function writeEpub(e, m, cover) {
  const { opf, md } = e, prefix = e.opf.documentElement.lookupPrefix(OPF);
  const el = (n, v) => { const x = opf.createElementNS(DC, 'dc:' + n); x.textContent = v; md.append('  ', x, '\n'); return x; };
  const metaEl = attrs => { const x = opf.createElementNS(OPF, (prefix ? prefix + ':' : '') + 'meta'); for (const k in attrs) if (k !== 'text') x.setAttribute(k, attrs[k]); if (attrs.text) x.textContent = attrs.text; md.append('  ', x, '\n'); return x; };
  const drop = x => { const id = x.getAttribute('id'); if (id) byTag(md, 'meta').filter(r => r.getAttribute('refines') === '#' + id).forEach(r => r.remove()); x.remove(); };
  const old = readMeta(e);
  const one = (n, v, req) => { const l = dc(e, n); if (!v && !req) return l.forEach(drop); if (l[0]) l[0].textContent = v; else el(n, v); };
  if (m.title !== old.title) { byTag(md, 'meta').filter(x => x.getAttribute('name') === 'calibre:title_sort' || (dc(e, 'title')[0]?.id && x.getAttribute('refines') === '#' + dc(e, 'title')[0].id && x.getAttribute('property') === 'file-as')).forEach(x => x.remove()); one('title', m.title || 'Sin título', true); }
  if (m.author !== old.author) { dc(e, 'creator').forEach(drop); m.author.split(/\s*[,;]\s*/).filter(Boolean).forEach(a => { const c = el('creator', a); if (!e.v3) c.setAttributeNS(OPF, 'opf:role', 'aut'); }); }
  if (m.publisher !== old.publisher) one('publisher', m.publisher);
  if (m.language !== old.language) one('language', m.language || 'und', true);
  if (m.synopsis !== old.synopsis) one('description', m.synopsis);
  if (m.published !== old.published) { const l = dc(e, 'date'), p = l.find(d => /publication/i.test(d.getAttributeNS(OPF, 'event') || '')) || l[0]; if (!m.published) p?.remove(); else if (p) p.textContent = m.published; else el('date', m.published); }
  if (m.isbn !== old.isbn) {
    const uidRef = opf.documentElement.getAttribute('unique-identifier'), l = dc(e, 'identifier'), cur = l.find(isIsbn);
    // El identificador único del libro no se borra: otros lectores guardan tu posición con él.
    if (cur && cur.getAttribute('id') !== uidRef) drop(cur);
    if (m.isbn) { const x = el('identifier', e.v3 ? 'urn:isbn:' + m.isbn : m.isbn); if (!e.v3) x.setAttributeNS(OPF, 'opf:scheme', 'ISBN'); }
  }
  if (m.subjects.join('|') !== old.subjects.join('|')) { dc(e, 'subject').forEach(drop); m.subjects.forEach(s => el('subject', s)); }
  if (m.series !== old.series || String(m.seriesIndex) !== String(old.seriesIndex)) {
    ['calibre:series', 'calibre:series_index'].forEach(n => metaN(e, n)?.remove());
    byTag(md, 'meta').filter(x => x.getAttribute('property') === 'belongs-to-collection').forEach(drop);
    if (m.series) {
      metaEl({ name: 'calibre:series', content: m.series }); metaEl({ name: 'calibre:series_index', content: String(m.seriesIndex || 1) });
      if (e.v3) { metaEl({ property: 'belongs-to-collection', id: 'lectura-serie', text: m.series }); metaEl({ refines: '#lectura-serie', property: 'collection-type', text: 'series' }); metaEl({ refines: '#lectura-serie', property: 'group-position', text: String(m.seriesIndex || 1) }); }
    }
  }
  if (e.v3) { const mod = byTag(md, 'meta').find(x => x.getAttribute('property') === 'dcterms:modified'), now = new Date().toISOString().slice(0, 19) + 'Z'; if (mod) mod.textContent = now; else metaEl({ property: 'dcterms:modified', text: now }); }
  const repl = {};
  if (cover) {
    let i = coverItem(e);
    if (i && /jpe?g|png/.test(i.type)) repl[i.path] = await (await toImage(cover, /png/.test(i.type) ? 'image/png' : 'image/jpeg')).blob.arrayBuffer();
    else {
      const dir = e.opfPath.includes('/') ? e.opfPath.replace(/[^/]+$/, '') : '';
      e.items.forEach(x => x.props && x.el.setAttribute('properties', x.props.replace(/\bcover-image\b/, '').trim()));
      e.items.forEach(x => x.el.getAttribute('properties') === '' && x.el.removeAttribute('properties'));
      const x = opf.createElementNS(OPF, (prefix ? prefix + ':' : '') + 'item');
      x.setAttribute('id', 'lectura-cover'); x.setAttribute('href', 'lectura-cover.jpg'); x.setAttribute('media-type', 'image/jpeg');
      if (e.v3) x.setAttribute('properties', 'cover-image');
      byTag(opf, 'manifest')[0].append(x, '\n');
      metaN(e, 'cover')?.remove(); i = { id: 'lectura-cover' };
      repl[dir + 'lectura-cover.jpg'] = await (await toImage(cover)).blob.arrayBuffer();
    }
    if (!metaN(e, 'cover')) metaEl({ name: 'cover', content: i.id });
  }
  let s = new XMLSerializer().serializeToString(opf);
  if (!s.startsWith('<?xml')) s = '<?xml version="1.0" encoding="UTF-8"?>\n' + s;
  s = s.replace(/^<\?xml[^>]*\?>/, '<?xml version="1.0" encoding="UTF-8"?>');
  repl[e.opfPath] = s;
  const out = new JSZip();
  out.file('mimetype', 'application/epub+zip', { compression: 'STORE' }); // debe ir primero y sin comprimir
  for (const [p, f] of Object.entries(e.zip.files)) if (!f.dir && p !== 'mimetype') { out.file(p, repl[p] ?? await f.async('uint8array'), { date: f.date, createFolders: false }); delete repl[p]; }
  for (const p in repl) out.file(p, repl[p], { createFolders: false });
  return out.generateAsync({ type: 'blob', mimeType: 'application/epub+zip', compression: 'DEFLATE' });
}

export async function toc(e) {
  const nav = e.items.find(i => /\bnav\b/.test(i.props)), out = [];
  if (nav && e.zip.file(nav.path)) {
    const d = xml(await e.txt(nav.path), 'text/html');
    const n = [...d.querySelectorAll('nav')].find(x => /toc/.test(x.getAttribute('epub:type') || '')) || d.querySelector('nav');
    n?.querySelectorAll('a[href]').forEach(a => { let k = 0, p = a; while ((p = p.parentElement) && p !== n) if (p.tagName === 'OL') k++; out.push({ t: a.textContent.trim(), href: a.getAttribute('href'), base: nav.path, k: k - 1 }); });
  }
  if (!out.length) {
    const ncx = e.items.find(i => /ncx/.test(i.type)), s = ncx && await e.txt(ncx.path);
    if (s) byTag(xml(fixEnt(s)), 'navPoint').forEach(p => { let k = 0, q = p; while ((q = q.parentElement) && q.localName === 'navPoint') k++; out.push({ t: byTag(p, 'text')[0]?.textContent.trim() || '', href: byTag(p, 'content')[0]?.getAttribute('src') || '', base: ncx.path, k }); });
  }
  return out.map(x => { const [h, f] = x.href.split('#'); const p = h ? resolve(x.base, h) : x.base; return { t: x.t || 'Sin título', k: Math.max(0, x.k), i: e.spine.findIndex(s => s.path === p), frag: f || '' }; }).filter(x => x.i >= 0);
}
export async function estimatePages(e) {
  let n = 0;
  for (const s of e.spine) n += (await e.txt(s.path)).replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').length;
  return Math.max(1, Math.round(n / 1800));
}
// Prepara un capítulo: incrusta imágenes y estilos, y quita todo lo ejecutable o remoto.
export async function chapter(e, i, urls) {
  const it = e.spine[i], src = fixEnt(await e.txt(it.path));
  let d = xml(src, 'application/xhtml+xml');
  if (d.querySelector('parsererror') || !d.querySelector('body')) d = xml(src.replace(/<(title|script|style|iframe|textarea|a|div|p|span)\b([^>]*)\/>/gi, '<$1$2></$1>'), 'text/html');
  const blob = async p => {
    if (!p || !e.zip.file(p)) return '';
    if (!urls.has(p)) urls.set(p, URL.createObjectURL(new Blob([await e.zip.file(p).async('uint8array')], { type: e.items.find(x => x.path === p)?.type || '' })));
    return urls.get(p);
  };
  const css = async (s, base) => {
    s = s.replace(/@import[^;]+;/g, ''); let out = '', last = 0;
    for (const m of s.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)) { out += s.slice(last, m.index) + `url("${m[2].startsWith('data:') ? m[2] : await blob(resolve(base, m[2]))}")`; last = m.index + m[0].length; }
    return (out + s.slice(last)).replace(/<\/style/gi, '');
  };
  d.querySelectorAll('script,iframe,object,embed,form,base,meta,audio,video,noscript').forEach(x => x.remove());
  let styles = '';
  for (const x of d.querySelectorAll('link,style')) {
    if (x.localName === 'style') styles += await css(x.textContent, it.path);
    else if (/stylesheet/.test(x.getAttribute('rel') || '')) { const p = resolve(it.path, x.getAttribute('href') || ''), s = p && await e.txt(p); if (s) styles += await css(s, p); }
    x.remove();
  }
  for (const x of d.querySelectorAll('*')) for (const a of [...x.attributes]) {
    const n = a.localName.toLowerCase();
    if (n.startsWith('on') || n === 'srcset' || n === 'srcdoc') x.removeAttributeNode(a);
    else if (n === 'src' || (n === 'href' && x.localName !== 'a')) { if (!a.value.startsWith('#')) a.value = a.value.startsWith('data:image/') ? a.value : await blob(resolve(it.path, a.value)); }
    else if (n === 'href' && /^\s*(javascript|data|vbscript):/i.test(a.value)) x.removeAttributeNode(a);
    else if (n === 'style') a.value = await css(a.value, it.path);
  }
  const b = d.querySelector('body');
  return { styles, html: [...b.childNodes].map(n => n.nodeType === 1 ? n.outerHTML : n.nodeType === 3 ? n.textContent.replace(/&/g, '&amp;').replace(/</g, '&lt;') : '').join(''), cls: b.getAttribute('class') || '', path: it.path };
}

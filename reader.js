// Lector de ePub (páginas por columnas) y PDF.
import { S, setSet } from './db.js';
import { openEpub, chapter, toc, resolve } from './epub.js';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const VENDOR = window.LECTURA_CDN || new URL('./', import.meta.url).href;
export const THEMES = { claro: ['#ffffff', '#1b1b22'], gris: ['#2a2a2a', '#dcdcdc'], oscuro: ['#121212', '#cfcfcf'] };
const FONTS = { Literata: 'Literata,Georgia,serif', Geist: 'Geist,system-ui,sans-serif', Original: '' };
let pdfjs;
export async function loadPdf(blob) {
  if (!pdfjs) { pdfjs = await import(VENDOR + (window.LECTURA_CDN ? 'legacy/build/pdf.min.mjs' : 'pdf.min.js')); pdfjs.GlobalWorkerOptions.workerSrc = VENDOR + (window.LECTURA_CDN ? 'legacy/build/pdf.worker.min.mjs' : 'pdf.worker.min.js'); }
  return pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), wasmUrl: VENDOR, standardFontDataUrl: VENDOR, isEvalSupported: false }).promise;
}
export async function renderPdf(doc, n, width, zoom = 1) {
  const p = await doc.getPage(n), v0 = p.getViewport({ scale: 1 }), dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const css = width / v0.width * zoom, v = p.getViewport({ scale: Math.min(css * dpr, 4000 / Math.max(v0.width, v0.height)) });
  const c = document.createElement('canvas'); c.width = v.width; c.height = v.height; c.style.width = v0.width * css + 'px';
  await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v }).promise;
  return c;
}

export async function openReader(b, blob, cb) {
  const R = $('#reader'), isPdf = b.fileType === 'pdf';
  R.innerHTML = `<header><button class="ic" data-r="close" aria-label="Cerrar lector"><svg><use href="#i-back"/></svg></button><b>${esc(b.title)}</b>
    <button class="ic" data-r="toc" aria-label="Índice"><svg><use href="#i-toc"/></svg></button><button class="ic" data-r="opts" aria-label="Ajustes del lector"><svg><use href="#i-text"/></svg></button></header>
    <main tabindex="-1"><p class="load">Abriendo libro…</p></main>
    <button id="rquote" hidden>Guardar cita</button>
    <footer><button class="ic" data-r="prev" aria-label="Página anterior"><svg><use href="#i-back"/></svg></button><div><input type="range" id="rrange" min="0" max="1000" aria-label="Posición en el libro"><span id="rpos" aria-live="off"></span></div><button class="ic flip" data-r="next" aria-label="Página siguiente"><svg><use href="#i-back"/></svg></button></footer>
    <section id="rpanel" hidden></section>`;
  R.hidden = false; document.body.classList.add('reading');
  const M = $('main', R), from = b.pct || 0; let active = 0, tick = Date.now(), lastAct = Date.now(), fwd = 0, pct = from, loc = b.loc, closed = false;
  const act = () => { lastAct = Date.now(); };
  // Solo cuenta el tiempo con la pantalla visible y actividad en los últimos 3 minutos.
  const timer = setInterval(() => { const n = Date.now(); if (!document.hidden && n - lastAct < 180000) active += Math.min(n - tick, 6000); tick = n; }, 5000);
  let lock; const wake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch {} }; wake();
  const vis = () => { tick = Date.now(); if (document.hidden) cb.save({ loc, pct }); else { act(); wake(); } };
  document.addEventListener('visibilitychange', vis);
  const theme = () => { const [bg, fg] = THEMES[S.set.readerTheme] || THEMES.claro; R.style.setProperty('--rb', bg); R.style.setProperty('--ri', fg); };
  theme();
  let E;
  const show = (p, label) => { const d = p - pct; if (d > 0 && E?.step) fwd += d; if (E) E.step = false; pct = p; $('#rrange').value = p * 10; $('#rpos').textContent = label; };
  const urls = new Map();
  const close = () => {
    if (closed) return; closed = true; clearInterval(timer); document.removeEventListener('visibilitychange', vis); removeEventListener('keydown', key); removeEventListener('resize', rs);
    try { lock?.release(); } catch {} urls.forEach(u => URL.revokeObjectURL(u)); E?.end?.(); R.hidden = true; R.innerHTML = ''; document.body.classList.remove('reading');
    cb.close({ loc, pct, from, fwd, minutes: active / 60000 });
  };
  const key = e => { if (e.target.matches?.('input[type=range],select')) return; if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); go(1); } else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); go(-1); } else if (e.key === 'Escape') $('#rpanel').hidden ? cb.back() : ($('#rpanel').hidden = true); };
  let rt; const rs = () => { clearTimeout(rt); rt = setTimeout(() => E?.layout?.(), 200); };
  const go = n => { act(); $('#rpanel').hidden = true; if (E) { E.step = n > 0; E.go(n); } };
  const tap = (x, w) => { if (x < w * .3) go(-1); else if (x > w * .7) go(1); else R.classList.toggle('bare'); };
  addEventListener('keydown', key); addEventListener('resize', rs);

  try {
    E = isPdf ? await pdf() : await epub();
  } catch (e) { M.innerHTML = `<p class="load">${esc(e.message || 'No se pudo abrir el libro.')}</p>`; }

  R.onclick = e => {
    const a = e.target.closest('[data-r]')?.dataset.r; if (!a) return; act();
    const P = $('#rpanel');
    if (a === 'close') cb.back();
    else if (a === 'prev') go(-1); else if (a === 'next') go(1);
    else if (a === 'toc') {
      if (!P.hidden && P.dataset.k === 'toc') { P.hidden = true; return; } P.dataset.k = 'toc';
      P.innerHTML = '<h2>Índice</h2>' + (E?.toc?.length ? E.toc.map((t, i) => `<button class="row" data-r="jump" data-i="${i}" style="padding-left:${12 + t.k * 18}px">${esc(t.t)}</button>`).join('') : '<p>Este libro no trae índice.</p>'); P.hidden = false;
    } else if (a === 'jump') { P.hidden = true; E.jump(E.toc[+e.target.closest('[data-i]').dataset.i]); }
    else if (a === 'opts') {
      if (!P.hidden && P.dataset.k === 'opts') { P.hidden = true; return; } P.dataset.k = 'opts';
      const seg = (k, l) => `<div class="seg">${l.map(([v, t]) => `<button data-r="set" data-k="${k}" data-v="${v}" aria-pressed="${String(S.set[k]) === String(v)}">${t}</button>`).join('')}</div>`;
      P.innerHTML = '<h2>Lectura</h2>' + (isPdf ? '<label>Zoom</label><div class="seg"><button data-r="zoom" data-v="-1">Reducir</button><button data-r="zoom" data-v="0">Ajustar</button><button data-r="zoom" data-v="1">Ampliar</button></div>'
        : `<label>Tamaño de letra</label><div class="seg"><button data-r="size" data-v="-1" aria-label="Letra más pequeña">A−</button><button data-r="size" data-v="1" aria-label="Letra más grande">A+</button></div><label>Letra</label>${seg('readerFont', Object.keys(FONTS).map(f => [f, f]))}<label>Interlineado</label>${seg('readerLine', [[1.4, 'Justo'], [1.6, 'Normal'], [1.85, 'Amplio']])}`)
        + `<label>Fondo</label>${seg('readerTheme', [['claro', 'Claro'], ['gris', 'Gris'], ['oscuro', 'Oscuro']])}`; P.hidden = false;
    } else if (a === 'set') { const t = e.target.closest('button'), v = t.dataset.v; setSet({ [t.dataset.k]: t.dataset.k === 'readerLine' ? +v : v }); t.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === t)); theme(); E?.layout?.(); }
    else if (a === 'size') { setSet({ readerSize: Math.min(34, Math.max(13, S.set.readerSize + +e.target.dataset.v * 2)) }); E?.layout?.(); }
    else if (a === 'zoom') E?.zoom?.(+e.target.dataset.v);
  };
  $('#rrange').onchange = e => { act(); E?.seek?.(e.target.value / 10); };
  $('#rquote').onclick = () => { const t = E?.sel?.(); if (t) cb.quote(t, pct); $('#rquote').hidden = true; };

  async function epub() {
    const e = await openEpub(blob);
    if (e.drm) throw new Error('Este ePub está protegido con DRM y solo se puede leer en la app de la tienda donde lo compraste.');
    const size = e.spine.map(s => e.zip.file(s.path)._data?.uncompressedSize || 1000), total = size.reduce((a, x) => a + x, 0), before = size.map((_, i) => size.slice(0, i).reduce((a, x) => a + x, 0));
    const T = await toc(e); let i = 0, page = 0, pages = 1, w = 1, f, anchor = 0, path = '', turn = 0;
    // Safari no entrega toques en marcos sin scripts; ahí la CSP de la app impide que el libro ejecute código.
    const webkit = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium/.test(navigator.userAgent), sb = 'allow-same-origin' + (webkit && !window.LECTURA_CDN ? ' allow-scripts' : '');
    const place = () => { f.contentDocument.body.style.transform = `translateX(${-page * w}px)`; };
    const upd = () => {
      place(); anchor = page / pages; loc = { i, f: anchor };
      const end = i === e.spine.length - 1 && page === pages - 1;
      const p = end ? 100 : (before[i] + size[i] * page / pages) / total * 100, c = T.filter(t => t.i <= i).pop();
      show(p, `${Math.round(p)} % · pág. ${page + 1} de ${pages}${c ? ' · ' + c.t : ''}`);
    };
    const measure = () => {
      const d = f.contentDocument, B = d.body, [bg, fg] = THEMES[S.set.readerTheme] || THEMES.claro, font = FONTS[S.set.readerFont] ?? FONTS.Geist;
      w = f.clientWidth; const pad = w > 700 ? Math.round((w - 620) / 2) : 24;
      d.getElementById('lx').textContent = `html{height:100%;overflow:hidden;background:${bg}!important}
body{margin:0!important;padding:20px ${pad}px!important;box-sizing:border-box!important;width:${w}px!important;max-width:none!important;height:${f.clientHeight}px!important;column-width:${w - 2 * pad}px;column-gap:${2 * pad}px;column-fill:auto;overflow:visible!important;font-size:${S.set.readerSize}px!important;line-height:${S.set.readerLine}!important;color:${fg}!important;background:none!important;overflow-wrap:break-word;-webkit-text-size-adjust:100%}
${font ? `body,body p,body div,body span,body li,body h1,body h2,body h3,body blockquote{font-family:${font}!important}` : ''}body p,body li{line-height:inherit!important}
${bg === '#ffffff' ? '' : 'body *{color:inherit!important;background-color:transparent!important}'}a{color:inherit}img,svg,image{max-width:100%!important;max-height:${f.clientHeight - 60}px!important;object-fit:contain;break-inside:avoid}pre{white-space:pre-wrap}table{max-width:100%}`;
      pages = Math.max(1, Math.round((B.scrollWidth + pad - 2) / w));
    };
    const fontCss = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules].filter(r => r.type === 5).map(r => r.cssText.replace(/url\("?([^")]+)"?\)/g, (_, u) => `url("${new URL(u, s.href || location.href).href}")`)); } catch { return []; } }).join('');
    async function load(n, at, frag) {
      const my = ++turn, c = await chapter(e, n, urls); if (my !== turn || closed) return;
      const nf = document.createElement('iframe'); nf.setAttribute('sandbox', sb); nf.title = 'Texto del libro';
      nf.srcdoc = `<!DOCTYPE html><html lang="${esc(b.language || 'es')}"><meta charset="utf-8"><style>${fontCss}</style><style>${c.styles}</style><style id="lx"></style><body class="${esc(c.cls)}">${c.html}</body></html>`;
      await new Promise(r => { nf.onload = r; M.replaceChildren(nf); });
      if (my !== turn || closed) return;
      f = nf; i = n; path = c.path; const d = f.contentDocument;
      try { await Promise.race([d.fonts.ready, new Promise(r => setTimeout(r, 1500))]); } catch {}
      measure(); page = at === 'end' ? pages - 1 : Math.min(pages - 1, Math.floor((at || 0) * pages + 1e-6));
      if (frag) { const t = d.getElementById(frag) || d.getElementsByName(frag)[0]; if (t) page = Math.max(0, Math.min(pages - 1, Math.floor((t.getBoundingClientRect().left - d.body.getBoundingClientRect().left) / w))); }
      upd(); bind(d);
    }
    function bind(d) {
      let x0 = null, y0, t0;
      d.addEventListener('pointerdown', ev => { x0 = ev.clientX; y0 = ev.clientY; t0 = Date.now(); });
      d.addEventListener('touchend', ev => { const t = ev.changedTouches[0]; if (x0 == null || d.getSelection()?.toString()) return; const dx = t.clientX - x0; if (Math.abs(dx) > 45 && Math.abs(dx) > 1.5 * Math.abs(t.clientY - y0)) { x0 = null; ev.preventDefault(); go(dx < 0 ? 1 : -1); } }, { passive: false });
      d.addEventListener('click', ev => {
        const a = ev.target.closest?.('a[href]');
        if (a) { ev.preventDefault(); const h = a.getAttribute('href'); if (/^https?:/i.test(h)) { const l = document.createElement('a'); l.href = h; l.target = '_blank'; l.rel = 'noopener noreferrer'; l.click(); return; } const [p, fr] = h.split('#'), q = p ? resolve(path, p) : path, k = e.spine.findIndex(s => s.path === q); if (k >= 0) load(k, 0, fr); return; }
        if (x0 == null || d.getSelection()?.toString() || Date.now() - t0 > 500 || Math.abs(ev.clientX - x0) > 12) return; tap(ev.clientX, w);
      });
      d.addEventListener('selectionchange', () => { $('#rquote').hidden = !d.getSelection()?.toString().trim(); });
      d.addEventListener('keydown', key);
      d.addEventListener('scroll', () => { d.documentElement.scrollLeft = 0; d.documentElement.scrollTop = 0; });
    }
    const api = {
      toc: T, go(n) { const p = page + n; if (p >= 0 && p < pages) { page = p; upd(); } else if (p < 0 && i > 0) load(i - 1, 'end'); else if (p >= pages && i < e.spine.length - 1) load(i + 1, 0); },
      jump: t => load(t.i, 0, t.frag), seek(p) { let v = p / 100 * total, k = e.spine.length - 1; while (k && before[k] > v) k--; load(k, Math.min(.999, (v - before[k]) / size[k])); },
      layout() { if (!f) return; const a = anchor; measure(); page = Math.min(pages - 1, Math.floor(a * pages + 1e-6)); upd(); anchor = a; }, sel: () => { const s = f.contentDocument.getSelection(), t = s.toString().trim(); s.removeAllRanges(); return t; }
    };
    if (loc?.i != null && loc.i < e.spine.length) await load(loc.i, loc.f); else if (from > 0 && from < 100) await api.seek(from); else await load(0, 0);
    return api;
  }

  async function pdf() {
    const d = await loadPdf(blob), N = d.numPages; let n = Math.min(N, Math.max(1, loc?.p || Math.round(from / 100 * N) || 1)), z = 1, my = 0;
    const draw = async () => {
      const k = ++my, c = await renderPdf(d, n, Math.min(M.clientWidth, 900), z); if (k !== my || closed) return;
      const box = document.createElement('div'); box.className = 'pdf'; box.append(c); M.replaceChildren(box); c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Página ' + n);
      loc = { p: n }; show(n / N * 100, `Pág. ${n} de ${N} · ${Math.round(n / N * 100)} %`);
    };
    let x0, y0;
    M.onpointerdown = e => { x0 = e.clientX; y0 = e.clientY; };
    M.onclick = e => { if (Math.abs(e.clientX - x0) < 12) tap(e.clientX - M.getBoundingClientRect().left, M.clientWidth); };
    M.ontouchend = e => { const t = e.changedTouches[0], dx = t.clientX - x0; if (z === 1 && Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(t.clientY - y0)) go(dx < 0 ? 1 : -1); };
    let T = [];
    try { const walk = async (l, k) => { for (const o of l || []) { let ds = o.dest; if (typeof ds === 'string') ds = await d.getDestination(ds); if (ds?.[0]) T.push({ t: o.title, k, p: typeof ds[0] === 'number' ? ds[0] + 1 : await d.getPageIndex(ds[0]) + 1 }); if (k < 3) await walk(o.items, k + 1); } }; await walk(await d.getOutline(), 0); } catch {}
    await draw();
    return { toc: T, go(s) { const m = n + s; if (m >= 1 && m <= N) { n = m; draw(); } }, jump(t) { n = t.p; draw(); }, seek(p) { n = Math.max(1, Math.round(p / 100 * N)); draw(); }, layout: draw,
      zoom(s) { z = s ? Math.min(4, Math.max(1, z * (s > 0 ? 1.35 : 1 / 1.35))) : 1; draw(); }, end: () => d.destroy() };
  }
  return { close };
}

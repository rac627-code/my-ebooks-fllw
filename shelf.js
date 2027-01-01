// Estantería principal: páginas de estantes con filas y columnas ajustables. Las medidas se guardan por dispositivo.
import { S, setSet, books } from './db.js';
import * as CI from './citas.js';
const $ = (s, r = document) => r.querySelector(s);
// La franja de citas ocupa el lugar de un estante; los demás conservan su altura.
const PRE = c => [['Grande', 2, 2], ['Mediana', 3, 3], ['Compacta', 5, 5]].map(([t, a, b]) => [t, a, b - (c ? 1 : 0)]);
const navAlto = () => { const n = $('#nav').getBoundingClientRect(); return n.height ? innerHeight - n.top + 4 : 0; };
const cfg = () => { const s = S.set.shelf || {}, c = { cols: innerWidth > 760 ? 7 : 3, rows: 2, fit: true, titles: false, citas: true, show: '', sort: 'added', ...s }; if (s.citas === undefined && s.rows > 2) c.rows = s.rows - 1; return c; };
const maxC = () => Math.min(14, Math.max(3, Math.floor(innerWidth / 44)));
let U, open = false, page = 0;
const list = c => { const o = { leyendo: 0, pendiente: 1, pausado: 2, terminado: 3, abandonado: 4 }, t = c.sort === 'title' || c.sort === 'author'; return books().filter(b => !c.show || b.status === c.show).sort((a, b) => c.sort === 'status' ? o[a.status] - o[b.status] || b.added - a.added : t ? String(a[c.sort] || '').localeCompare(b[c.sort] || '', 'es') : (b[c.sort] || 0) - (a[c.sort] || 0)); };
export function vShelf(V, u) {
  U = u; const c = cfg(), rng = (k, t, max) => `<div class="stp"><label for="sh-${k}">${t}</label><button class="ic" data-a="shstep" data-k="${k}" data-v="-1" aria-label="Menos">−</button><input type="range" id="sh-${k}" min="1" max="${max}" value="${Math.min(max, c[k])}"><button class="ic" data-a="shstep" data-k="${k}" data-v="1" aria-label="Más">+</button><output id="so-${k}"></output></div>`;
  const chk = (k, t) => `<label class="chk"><input type="checkbox" id="sh-${k}" ${c[k] ? 'checked' : ''}>${t}</label>`, opt = (l, v) => l.map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`).join('');
  V.innerHTML = `<div class="top" id="shtop"><h1>Mi estantería</h1><div class="tools"><a class="ic" href="#biblioteca" aria-label="Buscar y filtrar libros">${u.ico('find')}</a><button class="ic" data-a="shopen" aria-expanded="${open}" aria-controls="shpan" aria-label="Ajustar estantería">${u.ico('set')}</button><button class="ic solid" data-a="add" aria-label="Agregar un libro">${u.ico('plus')}</button></div></div>
  <section id="shpan" ${open ? '' : 'hidden'}><div class="seg" id="shpres"></div>${rng('cols', 'Libros por estante', maxC())}${rng('rows', 'Estantes', 10)}<p class="mute small" id="shsum"></p>
  <div class="two">${chk('fit', 'Encajar en la pantalla')}${chk('titles', 'Mostrar títulos')}${chk('citas', 'Mostrar citas abajo')}</div><div class="two"><div><label for="sh-show">Libros</label><select id="sh-show">${opt([['', 'Todos'], ...Object.entries(u.ST)], c.show)}</select></div><div><label for="sh-sort">Orden</label><select id="sh-sort">${opt([['added', 'Más recientes'], ['status', 'Estado'], ['title', 'Título'], ['author', 'Autor'], ['rating', 'Puntuación']], c.sort)}</select></div></div></section>
  <div id="shelf" tabindex="0" role="region" aria-label="Estantes"></div><div class="pager" id="pager"></div>${CI.html}`;
  $('#shelf').onscroll = e => { const p = Math.round(e.target.scrollLeft / e.target.clientWidth); if (p !== page) { page = p; pager(); } };
  draw(); if (c.citas) CI.show();
}
let pages = 1;
function pager() { const P = $('#pager'); if (P) P.innerHTML = pages > 1 ? `<button class="ic" data-a="shpage" data-v="-1" aria-label="Página anterior" ${page ? '' : 'disabled'}>${U.ico('back')}</button><span>${page + 1} de ${pages}</span><button class="ic flip" data-a="shpage" data-v="1" aria-label="Página siguiente" ${page < pages - 1 ? '' : 'disabled'}>${U.ico('back')}</button>` : ''; }
export function draw() {
  const el = $('#shelf'); if (!el) return;
  const c = cfg(), W = el.clientWidth, wide = innerWidth > 759, cols = Math.min(c.cols, maxC()), rows = c.rows, l = list(c), per = cols * rows; pages = Math.max(1, Math.ceil(l.length / per)); page = Math.min(page, pages - 1);
  const H = innerHeight - $('#shtop').offsetHeight - (pages > 1 ? 46 : 8) - (wide ? 112 : navAlto()), pad = Math.max(12, W * .035), gap = Math.max(5, W / cols * .1), hq = c.citas ? Math.max(118, H / (rows + 1)) : 0, R = (H - hq) / rows, plank = c.titles ? 34 : Math.max(8, Math.min(16, R * .07)), air = Math.max(8, Math.min(26, R * .1));
  let w = (W - 2 * pad - gap * (cols - 1)) / cols; if (c.fit) w = Math.max(24, Math.min(w, (R - plank - air) / 1.5));
  const rowH = c.fit ? Math.max(R, w * 1.5 + plank + air) : w * 1.5 + plank + air;
  el.style.cssText = `--w:${w}px;--rh:${rowH}px;--pl:${plank}px;--pad:${pad}px;--cols:${cols};--gap:${gap}px`;
  const ci = $('#cita'); ci.hidden = !c.citas; ci.style.height = (c.fit ? hq : Math.max(150, Math.min(260, rowH))) + 'px';
  $('#shpres').innerHTML = PRE(c.citas).map(([t, a, b]) => `<button data-a="shpre" data-c="${a}" data-r="${b}" aria-pressed="${a === cols && b === rows}">${t}<small>${a} × ${b}</small></button>`).join('');
  let h = ''; for (let p = 0; p < pages; p++) { h += '<div class="pg">'; for (let r = 0; r < rows; r++) { const x = l.slice((p * rows + r) * cols, (p * rows + r + 1) * cols); h += `<div class="sr"><div class="bk">${x.map(b => `<a href="#libro-${b.id}" aria-label="${U.esc(b.title)}, ${U.esc(b.author)}">${U.cover(b)}${b.status === 'leyendo' ? `<u style="width:${b.pct}%"></u>` : ''}</a>`).join('')}</div><div class="pk">${c.titles ? x.map(b => `<span>${U.esc(b.title)}</span>`).join('') : ''}</div></div>`; } h += '</div>'; }
  el.innerHTML = h + (l.length ? '' : `<div class="void"><p>${books().length ? 'No hay libros con ese estado.' : 'Tu estantería está vacía'}</p>${books().length ? '' : '<button class="btn pri" data-a="add">Agregar un libro</button>'}</div>`);
  el.scrollLeft = page * W; pager();
  for (const [k, v] of [['cols', cols], ['rows', rows]]) { $('#so-' + k).textContent = v; $('#sh-' + k).value = v; }
  $('#shsum').textContent = `${per} ${per === 1 ? 'libro' : 'libros'} por página, ${pages} ${pages === 1 ? 'página' : 'páginas'} en total.`;
}
const upd = p => { const c = cfg(), first = page * Math.min(c.cols, maxC()) * c.rows, n = { ...c, ...p }; S.set.shelf = n; page = 'show' in p || 'sort' in p ? 0 : Math.floor(first / (Math.min(n.cols, maxC()) * n.rows)); setSet({ shelf: n }); draw(); };
export const actions = {
  shopen: (_, e) => { open = !open; $('#shpan').hidden = !open; e.setAttribute('aria-expanded', open); if (open) scrollTo(0, 0); },
  shpre: t => upd({ cols: +t.c, rows: +t.r }), shstep: t => upd({ [t.k]: Math.max(1, Math.min(t.k === 'cols' ? maxC() : 10, Math.min(cfg()[t.k], t.k === 'cols' ? maxC() : 10) + +t.v)) }),
  shpage: t => { const el = $('#shelf'); el.scrollTo({ left: (page + +t.v) * el.clientWidth, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); }
};
export function input(t) { const k = t.id?.startsWith('sh-') && t.id.slice(3); if (!k) return; if (k === 'citas') { upd({ citas: t.checked, rows: Math.max(1, cfg().rows + (t.checked ? -1 : 1)) }); if (t.checked) CI.show(); return; } upd({ [k]: t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value }); }
let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(draw, 120); });

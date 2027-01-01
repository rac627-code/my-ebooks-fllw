import { S, open, isPersistent, reload, save, remove, setSet, books, sessions, book, uid, get, put, del, dump, merge, onChange } from './db.js';
import { openEpub, readMeta, coverBlob, writeEpub, toImage, thumb, estimatePages, cleanIsbn } from './epub.js';
import { search, details, fetchCover, sync, testKey, lookup, coverOptions } from './net.js';
import { parse as parseGR } from './goodreads.js';
import * as FO from './folder.js';
import * as CI from './citas.js';
import * as RE from './resumen.js';
import * as CR from './cristal.js';
import { vCal, actions as calA } from './calendario.js';
import { vShelf, actions as shA, input as shIn } from './shelf.js';
import { openReader, loadPdf, renderPdf } from './reader.js';

const VER = '10'; // igual que el número en sw.js
const DEMO = !!window.LECTURA_CDN;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const V = $('#view'), sheet = $('#sheet');
const FMT = { fisico: 'Físico', ebook: 'Ebook', audio: 'Audiolibro' };
const ST = { leyendo: 'Leyendo', pendiente: 'Por leer', terminado: 'Terminado', pausado: 'En pausa', abandonado: 'Abandonado' };
const ico = n => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const nf = (n, d = 0) => Number(n || 0).toLocaleString('es', { maximumFractionDigits: d });
const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dt = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const addD = (s, n) => { const d = dt(s); d.setDate(d.getDate() + n); return ymd(d); };
const fecha = (s, o = { day: 'numeric', month: 'short', year: 'numeric' }) => s ? dt(s).toLocaleDateString('es', o) : '';
const hm = m => { m = Math.round(m || 0); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : 0; };
const plur = (n, a, b) => `${nf(n)} ${n === 1 ? a : b}`;

/* ---------- Cálculos ---------- */
const pagina = b => Math.round((b.pct || 0) / 100 * (b.pages || 0));
const estado = b => total(b) ? posTxt(b, b.pct) : '';
function porDia() { const m = {}; for (const s of sessions()) { const d = m[s.date] ||= { p: 0, m: 0, n: 0 }; d.p += s.pages || 0; d.m += s.minutes || 0; d.n++; } return m; }
// La meta del día se cumple por páginas o por minutos, lo que ocurra primero: así cuentan igual papel y audio.
const ratio = d => d ? Math.max((d.p || 0) / (S.set.goalPages || 1), (d.m || 0) / (S.set.goalMin || 1)) : 0;
const ok = d => ratio(d) >= .999;
function rachas(D) {
  let c = 0, d = ymd(); if (!ok(D[d])) d = addD(d, -1); while (ok(D[d])) { c++; d = addD(d, -1); }
  let best = 0, run = 0, prev = ''; for (const k of Object.keys(D).filter(k => ok(D[k])).sort()) { run = prev && addD(prev, 1) === k ? run + 1 : 1; best = Math.max(best, run); prev = k; }
  return { c, best };
}
function pronostico(b) {
  if (b.status !== 'leyendo' || !(b.pct > 0)) return '';
  const since = addD(ymd(), -13), l = sessions().filter(s => s.bookId === b.id && s.date >= since), adv = l.reduce((a, s) => a + Math.max(0, s.to - s.from), 0);
  if (!adv) return ''; const first = l.reduce((a, s) => s.date < a ? s.date : a, ymd()), days = Math.max(1, Math.round((dt(ymd()) - dt(first)) / 864e5) + 1);
  const left = Math.ceil((100 - b.pct) / (adv / days)); return left < 400 ? `A este ritmo lo terminas el ${fecha(addD(ymd(), left), { day: 'numeric', month: 'long' })}` : '';
}

/* ---------- Piezas ---------- */
const PAL = [['#262626', '#f1f1f1'], ['#3a3a3a', '#fafafa'], ['#525252', '#ffffff'], ['#bdbdbd', '#161616'], ['#e4e4e4', '#161616'], ['#1b1b1b', '#d6d6d6'], ['#8c8c8c', '#0e0e0e']];
// Portadas propias para libros sin imagen: gris liso con una forma distinta.
const PAT = ['none', 'radial-gradient(circle at 72% 66%,#ffffff24 0 27%,#0000 27.5%)', 'linear-gradient(155deg,#0000 58%,#0003 58.3%)', 'repeating-linear-gradient(0deg,#ffffff1c 0 1px,#0000 1px 9%)', 'linear-gradient(90deg,#0000 70%,#ffffff1f 70.3%)', 'radial-gradient(circle at 100% 100%,#0004 0 48%,#0000 48.5%)'];
const hash = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
function cover(b) {
  const h = hash(b.title || ''), [c, i] = PAL[h % PAL.length], pt = PAT[(h >> 4) % PAT.length], src = b.thumb || (/^https:\/\//.test(b.coverUrl || '') && !DEMO ? b.coverUrl : '');
  return `<span class="cw"><span class="cov" style="position:relative;inset:auto;max-height:none;--c:${c};--ci:${i};background-image:${pt}"><span>${esc(b.title)}</span><i>${esc(b.author)}</i><em aria-hidden="true">${esc((b.title || '').replace(/^(el|la|los|las|un|una)\s+/i, '').charAt(0).toUpperCase())}</em>${src ? `<img src="${esc(src)}" alt="" loading="lazy" data-cov>` : ''}</span></span>`;
}
document.addEventListener('error', e => { if (e.target.matches?.('[data-cov]')) e.target.remove(); }, true);
const bar = p => `<div class="bar"><b style="width:${Math.min(100, Math.max(0, p))}%"></b></div>`;
const stars = n => n ? `<span class="st" role="img" aria-label="${n} de 5 estrellas">${[1, 2, 3, 4, 5].map(i => `<svg class="${i <= n ? 'on' : ''}"><use href="#i-star"/></svg>`).join('')}</span>` : '';
const starBtns = (n, a = 'rate') => `<div class="stars" role="group" aria-label="Puntuación">${[1, 2, 3, 4, 5].map(i => `<button type="button" class="${i <= n ? 'on' : ''}" data-a="${a}" data-n="${i}" aria-label="${plur(i, 'estrella', 'estrellas')}" aria-pressed="${i === n}">${ico('star')}</button>`).join('')}</div>`;
let tt; function toast(t, undo) { const T = $('#toast'); T.textContent = t; if (undo) { const b = document.createElement('button'); b.textContent = 'Deshacer'; b.onclick = () => { T.classList.remove('on'); undo(); }; T.append(b); } T.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => T.classList.remove('on'), undo ? 7000 : 3500); }
function ask(t, yes, bad, alt) { return new Promise(r => { const d = $('#ask'); d.innerHTML = `<div class="in"><p>${esc(t)}</p><div class="btns"><button class="btn" data-v="">Cancelar</button>${alt ? `<button class="btn" data-v="alt">${esc(alt)}</button>` : ''}<button class="btn ${bad ? 'bad' : 'pri'}" data-v="1">${esc(yes)}</button></div></div>`; let v = false; d.onclick = e => { const b = e.target.closest('button'); if (b) { v = b.dataset.v === 'alt' ? 'alt' : !!b.dataset.v; d.close(); } }; d.onclose = () => r(v); d.showModal(); }); }
let onSheetClose = null;
function openSheet(title, html) { sheet.innerHTML = `<div class="sh"><h2>${esc(title)}</h2><button class="ic" data-a="close" aria-label="Cerrar">${ico('x')}</button></div>${html}`; if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
sheet.addEventListener('close', () => { if (sheet.open) return; onSheetClose?.(); onSheetClose = null; sheet.innerHTML = ''; });
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
const seg = (name, l, v, a = 'seg') => `<div class="seg" data-name="${name}">${l.map(([k, t]) => `<button type="button" data-a="${a}" data-v="${k}" aria-pressed="${k === v}">${t}</button>`).join('')}</div>`;
const segV = (n, r = sheet) => $(`[data-name=${n}] [aria-pressed=true]`, r)?.dataset.v;
async function download(blob, name) {
  name = name.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/ +/g, ' ').trim() || 'archivo';
  if (window.claude?.use) { const d = await window.claude.use('downloads'); if (!d) return toast('Las descargas no están disponibles en esta vista.'); try { await d.save({ filename: name, data: blob }); } catch { toast('No se guardó el archivo.'); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const mimeOf = b => b.fileType === 'pdf' ? 'application/pdf' : 'application/epub+zip';
const canSend = b => { try { return !!navigator.canShare?.({ files: [new File(['x'], 'x.' + b.fileType, { type: mimeOf(b) })] }); } catch { return false; } };
const persist = () => navigator.storage?.persist?.().catch(() => {});

/* ---------- Pantallas ---------- */
const leyendo = () => { const last = {}; for (const s of sessions()) last[s.bookId] = Math.max(last[s.bookId] || 0, s.ts || 0); return books().filter(b => b.status === 'leyendo').sort((a, b) => (last[b.id] || b.added) - (last[a.id] || a.added)); };
function vHoy() {
  const l = leyendo(), b = l[0], D = porDia(), t = D[ymd()] || { p: 0, m: 0 }, r = rachas(D), run = S.set.timer;
  const hoy = new Date(), mon = addD(ymd(), -((hoy.getDay() + 6) % 7)), day = hoy.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
  const year = ymd().slice(0, 4), done = books().filter(b => b.status === 'terminado' && b.finished?.startsWith(year)).length;
  const head = `<div class="day"><span>${day[0].toUpperCase() + day.slice(1)}</span><span>${r.c ? `Racha: ${plur(r.c, 'día', 'días')}` : 'Empieza tu racha hoy'}</span></div>`;
  const sample = books().some(b => b.demo) ? `<div class="note small">Los libros y sesiones que ves son de ejemplo. <button class="link" style="padding:0;min-height:0" data-a="cleardemo">Borrarlos y empezar de cero</button></div>` : '';
  const n = l.length - 1, dia = [t.p || !t.m ? plur(t.p, 'página', 'páginas') : '', t.m ? hm(t.m) : ''].filter(Boolean).join(' y ');
  V.innerHTML = `<section class="hero">${head}${b ? `<div class="now"><a href="#libro-${b.id}" aria-label="Abrir ficha de ${esc(b.title)}">${cover(b)}</a><div><h1>${esc(b.title)}</h1><p class="who">${esc(b.author)}</p><p class="pcts">${nf(b.pct)}<small> %</small></p><p style="margin:0">${estado(b)}</p></div></div>
    <div class="btns"><button class="btn pink" data-a="log" data-id="${b.id}">Registrar</button>${b.hasFile ? `<a class="btn" href="#leer-${b.id}">Leer</a>` : ''}<button class="btn" data-a="timer" data-id="${b.id}">${run ? `Detener <span id="clock"></span>` : 'Cronómetro'}</button></div>`
    : `<h1>¿Qué estás leyendo?</h1><p class="who">Agrega el libro que tienes a medias, en papel, ebook o audio, y anota tu avance de hoy.</p><div class="btns"><button class="btn pink" data-a="add">Agregar un libro</button></div>`}</section>${sample}
    <section class="meta1 caja"><div class="row2"><span class="big">${dia}</span><span class="mute">de ${S.set.goalPages} pág. o ${S.set.goalMin} min</span></div>${bar(ratio(t) * 100)}
    <div class="week">${[0, 1, 2, 3, 4, 5, 6].map(i => { const d = addD(mon, i), x = D[d]; return `<div class="${d === ymd() ? 'hoy' : ''}" title="${x ? `${nf(x.p)} páginas, ${hm(x.m)}` : 'Sin lectura'}"><b class="${ok(x) ? 'ok' : ''}"><i style="height:${Math.min(100, ratio(x) * 100)}%"></i></b>${'LMXJVSD'[i]}</div>`; }).join('')}</div></section>
    ${n > 0 ? `<section class="oth" aria-label="También estás leyendo">${l.slice(1).map(b => `<div><a href="#libro-${b.id}">${cover(b)}<span><b>${esc(b.title)}</b><small>${nf(b.pct)} %</small>${bar(b.pct)}</span></a><button class="ic" data-a="log" data-id="${b.id}" aria-label="Registrar avance de ${esc(b.title)}">${ico('plus')}</button></div>`).join('')}</section>` : ''}
    <section class="meta1 anual"><div class="row2"><span><b>${done} de ${plur(S.set.goalYear, 'libro', 'libros')}</b> en ${year}</span><span class="mute">${done ? paceYear(done) : ''}</span></div>${bar(done / S.set.goalYear * 100)}</section>
    ${CI.html}`;
  CI.show();
  tickClock();
}
function paceYear(done) { const n = new Date(), a = new Date(n.getFullYear(), 0, 1), f = (n - a) / (new Date(n.getFullYear() + 1, 0, 1) - a), d = done - Math.floor(S.set.goalYear * f); return done >= S.set.goalYear ? 'Meta cumplida' : d > 0 ? `${plur(d, 'libro', 'libros')} por delante` : d < 0 ? `${plur(-d, 'libro', 'libros')} por detrás` : 'Vas al día'; }
function tickClock() { const c = $('#clock'); if (c && S.set.timer) { const s = Math.floor((Date.now() - S.set.timer.start) / 1000); c.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; } }
setInterval(tickClock, 1000);

const F = { q: '', st: '', fmt: '', sort: 'added' };
function vBib() {
  V.innerHTML = `<div class="top"><a class="ic" style="margin-left:-12px" href="#estanteria" aria-label="Volver a la estantería">${ico('back')}</a><h1 style="flex:1">Buscar</h1><button class="btn pri" data-a="add">${ico('plus')}Agregar</button></div>
    <input class="search" id="fq" type="search" placeholder="Buscar en tu biblioteca" aria-label="Buscar en tu biblioteca" value="${esc(F.q)}">
    <div class="chips">${[['', 'Todos'], ...Object.entries(ST)].map(([k, t]) => `<button data-a="fst" data-v="${k}" aria-pressed="${F.st === k}">${t}</button>`).join('')}</div>
    <div class="two" style="margin-top:8px"><select id="ffmt" aria-label="Formato"><option value="">Todos los formatos</option>${Object.entries(FMT).map(([k, t]) => `<option value="${k}" ${F.fmt === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <select id="fsort" aria-label="Orden">${[['added', 'Más recientes'], ['title', 'Título'], ['author', 'Autor'], ['rating', 'Puntuación'], ['pct', 'Avance']].map(([k, t]) => `<option value="${k}" ${F.sort === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div><div id="grid"></div>`;
  drawGrid();
}
const norm = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
function drawGrid() {
  const q = norm(F.q), l = books().filter(b => (!F.st || b.status === F.st) && (!F.fmt || b.format === F.fmt) && (!q || norm([b.title, b.author, b.series, b.isbn, (b.subjects || []).join(' ')].join(' ')).includes(q)));
  const s = F.sort, tx = s === 'title' || s === 'author'; l.sort((a, b) => tx ? String(a[s] || '').localeCompare(b[s] || '', 'es') : (b[s] || 0) - (a[s] || 0));
  $('#grid').innerHTML = l.length ? `<div class="grid">${l.map(b => `<a href="#libro-${b.id}">${cover(b)}<b>${esc(b.title)}</b><div class="meta">${ico(b.format)}${b.rating ? stars(b.rating) : b.status === 'leyendo' ? nf(b.pct) + ' %' : ST[b.status]}</div>${b.status === 'leyendo' ? bar(b.pct) : ''}</a>`).join('')}</div>` : `<p class="load">${books().length ? 'Ningún libro coincide con estos filtros.' : 'Tu biblioteca está vacía. Agrega tu primer libro buscándolo por título o ISBN.'}</p>`;
}
function vLibro(id) {
  const b = book(id); if (!b) { location.replace('#biblioteca'); return; }
  const ss = sessions().filter(s => s.bookId === id).sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts), min = ss.reduce((a, s) => a + (s.minutes || 0), 0), pr = pronostico(b);
  const dl = [['Formato', FMT[b.format]], ['Serie', b.series ? b.series + (b.seriesIndex ? `, n.º ${b.seriesIndex}` : '') : ''], ['Publicación', b.published], ['Editorial', b.publisher], ['ISBN', b.isbn], ['Páginas', b.pages ? b.pages + (b.pagesEst ? ' (estimadas)' : '') : ''], ['Duración', b.format === 'audio' && b.minutes ? hm(b.minutes) : ''], ['Narración', b.narrator], ['Idioma', idioma(b.language)], ['Géneros', (b.subjects || []).join(', ')], ['Empezado', fecha(b.started)], ['Terminado', fecha(b.finished)], ['Tiempo leído', min ? hm(min) : '']].filter(x => x[1]);
  V.innerHTML = `<div class="top" style="padding-bottom:6px"><a class="ic" style="margin-left:-12px;color:inherit" href="#estanteria" aria-label="Volver a la estantería">${ico('back')}</a><button class="btn" data-a="edit" data-id="${id}">Editar</button></div>
  <div class="fich">${cover(b)}<div><h1>${esc(b.title)}</h1><p class="mute" style="margin:8px 0 0">${esc(b.author)}</p>${starBtns(b.rating || 0)}</div></div>
  <div style="margin-top:22px"><div class="row2"><span class="big">${nf(b.pct)} %</span><span class="mute">${estado(b)}</span></div><div style="margin:8px 0">${bar(b.pct)}</div>${pr ? `<p class="mute small">${pr}</p>` : ''}</div>
  <div class="btns">${b.status === 'terminado' ? `<button class="btn pri" data-a="ses" data-id="${id}">Agregar sesión</button>` : `<button class="btn pri" data-a="log" data-id="${id}">Registrar avance</button>`}<button class="btn" data-a="cov" data-id="${id}">${b.thumb || b.coverUrl ? 'Cambiar portada' : 'Buscar portada'}</button>${b.hasFile ? `<a class="btn pink" href="#leer-${id}">Leer</a>` : ''}</div>
  <label for="bst">Estado</label><select id="bst" data-id="${id}">${Object.entries(ST).map(([k, t]) => `<option value="${k}" ${b.status === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
  <div class="duo"><div>${b.synopsis ? `<h2>Sinopsis</h2><p class="syn ${b.synopsis.length > 380 ? 'cut' : ''}">${esc(b.synopsis)}</p>${b.synopsis.length > 380 ? '<button class="link" data-a="more">Leer completa</button>' : ''}` : ''}
  <h2>Tu reseña</h2><textarea id="brev" data-id="${id}" placeholder="Qué te pareció, qué quieres recordar" aria-label="Tu reseña">${esc(b.review)}</textarea></div>
  <div><h2>Datos del libro</h2><dl>${dl.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl><button class="link" data-a="complete" data-id="${id}">Completar datos en línea</button></div></div>
  <h2>Archivo</h2>${b.hasFile ? `<p class="mute">${b.fileType === 'pdf' ? 'PDF' : 'ePub'} guardado en este dispositivo.${FO.pathOf(b) && !FO.pending().includes(b) ? `<br>En tu carpeta: ${esc(FO.name())}/${esc(FO.pathOf(b))}` : FO.name() ? '<br>Pendiente de copiar a tu carpeta.' : ''}</p><div class="btns">${canSend(b) ? `<button class="btn pri" data-a="send" data-id="${id}">Enviar a otra app</button>` : ''}${b.fileType === 'epub' ? `<button class="btn" data-a="epubedit" data-id="${id}">Editar metadatos del ePub</button>` : ''}<button class="btn" data-a="dl" data-id="${id}">Descargar</button><button class="btn bad" data-a="rmfile" data-id="${id}">Quitar archivo</button></div>` : `<p class="mute">Adjunta un ePub o PDF para leerlo aquí. El avance se anota solo.</p><button class="btn" data-a="attach" data-id="${id}">Adjuntar archivo</button>`}
  <h2>Citas</h2>${(b.quotes || []).map((q, i) => `<blockquote><div>${esc(q.t)}${q.p ? `<small>${esc(q.p)}</small>` : ''}</div><button class="ic" data-a="rmquote" data-id="${id}" data-i="${i}" aria-label="Borrar cita">${ico('x')}</button></blockquote>`).join('')}<button class="link" data-a="quote" data-id="${id}">Agregar una cita</button>
  <h2>Sesiones</h2>${sesList(ss)}<button class="link" data-a="ses" data-id="${id}">Agregar una sesión a mano</button>
  <div class="btns" style="margin-top:32px"><button class="btn bad" data-a="rmbook" data-id="${id}">Eliminar libro</button></div>`;
}
const tramo = s => { const b = book(s.bookId); if (s.to == null || !b) return ''; const T = total(b), f = p => !T ? `${nf(p, 1)} %` : b.format === 'audio' ? hm(aUni(b, p)) : aUni(b, p), x = f(s.from), y = f(s.to); return x === y ? (T && b.format !== 'audio' ? `Página ${y}` : y) : T && b.format !== 'audio' ? `De la página ${x} a la ${y}` : `De ${x} a ${y}`; };
function sesList(ss) {
  const row = s => `<div class="ses"><div><b>${fecha(s.date)}</b><div class="mute small">${[tramo(s), s.pages ? plur(Math.round(s.pages), 'página', 'páginas') : '', s.minutes ? hm(s.minutes) : ''].filter(Boolean).join(' · ')}${s.note ? `<br>${esc(s.note)}` : ''}</div></div><div style="display:flex"><button class="link" data-a="sesed" data-id="${s.bookId}" data-s="${s.id}" aria-label="Editar sesión del ${fecha(s.date)}">Editar</button><button class="ic" data-a="rmses" data-id="${s.id}" aria-label="Borrar sesión del ${fecha(s.date)}">${ico('x')}</button></div></div>`;
  return ss.length ? ss.slice(0, 12).map(row).join('') + (ss.length > 12 ? `<details><summary class="more">Ver ${plur(ss.length - 12, 'sesión más', 'sesiones más')}</summary>${ss.slice(12).map(row).join('')}</details>` : '') : '<p class="mute">Aún no has registrado sesiones con este libro.</p>';
}
const idioma = c => { if (!c) return ''; try { const s = new Intl.DisplayNames('es', { type: 'language' }).of(c.replace('_', '-')); return s[0].toUpperCase() + s.slice(1); } catch { return c; } };

let year = '';
const count = l => { const m = {}; l.forEach(x => { if (x) m[x] = (m[x] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
const hbars = l => { const mx = Math.max(1, ...l.map(x => x[1])); return l.map(([k, n, t]) => `<div class="hb"><span>${esc(k)}</span><div class="bar"><b style="width:${n / mx * 100}%"></b></div><span>${t || nf(n)}</span></div>`).join(''); };
function vStats() {
  const all = sessions(), yrs = [...new Set([...all.map(s => s.date.slice(0, 4)), ...books().filter(b => b.finished).map(b => b.finished.slice(0, 4)), ymd().slice(0, 4)])].sort().reverse();
  if (year && !yrs.includes(year)) year = '';
  const inY = d => !year || d?.startsWith(year), ss = all.filter(s => inY(s.date)), fin = books().filter(b => b.status === 'terminado' && inY(b.finished)), rated = fin.filter(b => b.rating);
  const D = porDia(), r = rachas(D), reg = all.reduce((m, s) => { m[s.bookId] = (m[s.bookId] || 0) + (s.pages || 0); return m; }, {}), pag = ss.reduce((a, s) => a + (s.pages || 0), 0) + fin.filter(b => b.format !== 'audio').reduce((a, b) => a + Math.max(0, (b.pages || 0) - (reg[b.id] || 0)), 0), min = ss.reduce((a, s) => a + (s.minutes || 0), 0), days = new Set(ss.map(s => s.date)).size;
  // Con «Todo» se ven los últimos 12 meses; con un año, ese año. Así enero no empieza en blanco.
  const hoyM = new Date(), ms = Array.from({ length: 12 }, (_, i) => year ? `${year}-${String(i + 1).padStart(2, '0')}` : ymd(new Date(hoyM.getFullYear(), hoyM.getMonth() - 11 + i, 1, 12)).slice(0, 7)), M = ms.map(m => 'EFMAMJJASOND'[+m.slice(5) - 1]), Y = year || 'últimos 12 meses', mp = Array(12).fill(0), mm = Array(12).fill(0), mb = Array(12).fill(0);
  all.forEach(s => { const k = ms.indexOf(s.date.slice(0, 7)); if (k >= 0) { mp[k] += s.pages || 0; mm[k] += s.minutes || 0; } }); books().filter(b => b.status === 'terminado' && b.finished).forEach(b => { const k = ms.indexOf(b.finished.slice(0, 7)); if (k >= 0) mb[k]++; });
  const cols = (a, f = nf) => { const mx = Math.max(1, ...a); return `<div class="cols">${a.map((v, i) => `<div title="${f(v)}"><span>${v ? f(v) : ''}</span><b style="height:${v / mx * 140}px"></b>${M[i]}</div>`).join('')}</div>`; };
  const start = addD(ymd(), -((new Date().getDay() + 6) % 7) - 7 * 19); let heat = '';
  for (let i = 0; i < 140; i++) { const d = addD(start, i), x = D[d], q = ratio(x); heat += `<i class="${d > ymd() ? 'no' : !x ? '' : q >= .999 ? 'l3' : q >= .5 ? 'l2' : 'l1'}" title="${fecha(d)}: ${x ? `${nf(x.p)} páginas, ${hm(x.m)}` : 'sin lectura'}"></i>`; }
  const wd = Array(7).fill(0); ss.forEach(s => wd[(dt(s.date).getDay() + 6) % 7] += Math.max((s.pages || 0) / S.set.goalPages, (s.minutes || 0) / S.set.goalMin)); const wdn = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'], bw = wd.indexOf(Math.max(...wd));
  const lib = books(), dec = count(lib.map(b => { const y = String(b.firstYear || b.published || '').match(/\b(1[4-9]|20)\d\d\b/); return y ? y[0].slice(0, 3) + '0' : ''; })).sort((a, b) => a[0] - b[0]), dur = fin.filter(b => b.started && b.finished).map(b => (dt(b.finished) - dt(b.started)) / 864e5 + 1);
  V.innerHTML = `<div class="top"><h1>Estadísticas</h1><select id="syear" aria-label="Periodo" style="width:auto"><option value="">Todo</option>${yrs.map(y => `<option ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select></div>
  <a class="wrapb" href="#resumen"><span><b>Mi resumen de lectura</b><small>De la semana, el mes o el año, listo para compartir</small></span><i aria-hidden="true"><u></u><u></u><u></u><u></u></i></a>
  <div class="kpi">${[[nf(fin.length), fin.length === 1 ? 'libro terminado' : 'libros terminados'], [nf(pag), 'páginas leídas'], [hm(min), 'de lectura y escucha'], [rated.length ? nf(rated.reduce((a, b) => a + b.rating, 0) / rated.length, 1) : 'Sin datos', 'puntuación media'], [nf(r.c), 'días de racha actual'], [nf(r.best), 'días en tu mejor racha'], [nf(days), 'días con lectura'], [dur.length ? nf(dur.reduce((a, x) => a + x, 0) / dur.length) : 'Sin datos', 'días por libro, de media']].map(([a, t]) => `<div><span class="big">${a}</span><span class="mute">${t}</span></div>`).join('')}</div>
  <section class="gc"><h2>${days ? `Lees más los ${wdn[bw]}${bw > 4 ? 's' : ''}` : 'Tus últimas 20 semanas'}</h2><p class="mute small">Últimas 20 semanas, de lunes a domingo. El tono más intenso marca los días con la meta cumplida.</p><div class="heat">${heat}</div></section>
  <div class="duo"><div><h2>Páginas anotadas, ${Y}</h2>${cols(mp)}</div><div><h2>Minutos anotados, ${Y}</h2>${cols(mm)}</div><div><h2>Libros terminados, ${Y}</h2>${cols(mb)}</div>
  <div><h2>Tus puntuaciones</h2>${rated.length ? hbars([5, 4, 3, 2, 1].map(n => [plur(n, 'estrella', 'estrellas'), rated.filter(b => b.rating === n).length])) : '<p class="mute">Puntúa los libros que termines para ver el reparto.</p>'}</div></div>
  <h2 class="rvt" style="font-size:26px;margin-top:40px">Tu biblioteca</h2><p class="mute rvt">${plur(lib.length, 'libro', 'libros')} en total, ${nf(lib.reduce((a, b) => a + (b.pages || 0), 0))} páginas. ${plur(lib.filter(b => b.status === 'pendiente').length, 'libro te espera', 'libros te esperan')} por leer.</p>
  <div class="duo"><div><h2>Formatos</h2>${hbars(count(lib.map(b => FMT[b.format])))}</div><div><h2>Estados</h2>${hbars(count(lib.map(b => ST[b.status])))}</div>
  <div><h2>Autores más presentes</h2>${hbars(count(lib.flatMap(b => (b.author || '').split(/,\s*/))).slice(0, 6))}</div><div><h2>Géneros</h2>${hbars(count(lib.flatMap(b => b.subjects || [])).slice(0, 8)) || '<p class="mute">Sin géneros todavía.</p>'}</div>
  <div><h2>Década de publicación</h2>${hbars(dec.map(([k, n]) => [k + 's', n])) || '<p class="mute">Sin fechas todavía.</p>'}</div></div>`;
  CR.revelar(V);
}
let installEv = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; if (location.hash === '#ajustes') route(); });
let CD = { t: '', a: '', m: 'una', fijo: false }; // borrador: no se pierde al cambiar de pantalla
const citaRows = l => l.map(([c, i]) => `<div class="ses"><div class="cr"><p>${esc(c.t)}</p>${c.a ? `<span class="mute small">${esc(c.a)}</span>` : ''}</div><div style="display:flex"><button type="button" class="link" data-a="citaed" data-i="${i}" aria-label="Editar cita: ${esc(c.t.slice(0, 40))}">Editar</button><button type="button" class="ic" data-a="citarm" data-i="${i}" aria-label="Borrar cita: ${esc(c.t.slice(0, 40))}">${ico('x')}</button></div></div>`).join('') || '<p class="mute">Todavía no has guardado ninguna.</p>';
const citasNew = () => CD.m === 'varias' ? CI.parse(CD.t) : [CI.one(CD.t.split('\n'))].filter(Boolean).map(c => CD.a.trim() ? { ...c, a: CD.a.trim() } : c);
function drawCD() {
  const v = CD.m === 'varias', l = citasNew(), n = l.length; $('#cmodo').hidden = !CD.t.trim().includes('\n'); $('#caut').hidden = v; $$('#cmodo button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === CD.m));
  $('#cbtn').disabled = !n; $('#cbtn').textContent = v && n > 1 ? `Agregar ${n} citas` : 'Agregar cita'; $('#ncitas').textContent = v ? 'Una por línea, o separadas con una línea en blanco. El autor va al final, después de un guion.' : n && l[0].a && !CD.a.trim() ? `Autor reconocido: ${l[0].a}` : '';
}
async function addCitas() { const l = citasNew(), n = await CI.add(l); if (!l.length) return; CD = { t: '', a: '', m: 'una', fijo: false }; const y = scrollY; route(); scrollTo(0, y); $('#ct').focus({ preventScroll: true }); toast(!n ? 'Esa cita ya estaba guardada.' : n < l.length ? `${plur(n, 'cita agregada', 'citas agregadas')}; las demás ya estaban.` : plur(n, 'cita agregada', 'citas agregadas') + '.'); }
let cq = '';
function citasSheet() { openSheet('Mis citas', `<div class="in"><input id="cqs" type="search" placeholder="Buscar por texto o autor" aria-label="Buscar en mis citas" value="${esc(cq)}"><div id="csl"></div></div>`); drawCS(); }
function drawCS() { const q = norm(cq), l = CI.list().map((c, i) => [c, i]).filter(([c]) => !q || norm(c.t + ' ' + c.a).includes(q)); $('#csl').innerHTML = (q && !l.length ? '<p class="mute" style="margin-top:14px">Ninguna cita coincide.</p>' : citaRows(l.slice(0, 80))) + (l.length > 80 ? `<p class="mute small" style="margin-top:12px">Se muestran 80 de ${l.length}. Usa la búsqueda para encontrar las demás.</p>` : ''); }
let cback = false; const citasVer = () => { if (cback) citasSheet(); else sheet.close(); const y = scrollY; if (location.hash === '#ajustes') route(); scrollTo(0, y); };
function vAj() {
  const s = S.set;
  V.innerHTML = `<div class="top"><h1>Ajustes</h1></div>
  ${installEv ? '<button class="btn pri" data-a="install">Instalar en este dispositivo</button>' : ''}${isPersistent() ? '' : '<p class="note err">Este navegador no permite guardar datos. Lo que anotes se perderá al cerrar.</p>'}
  <h2>Citas</h2><form id="fcita"><label for="ct">Nueva cita</label><textarea id="ct" placeholder="Escribe o pega aquí el texto">${esc(CD.t)}</textarea>
  <div id="cmodo" ${CD.t.includes('\n') ? '' : 'hidden'}>${seg('cmodo', [['una', 'Es una sola cita'], ['varias', 'Son varias']], CD.m, 'cmodo')}</div><div id="caut" ${CD.m === 'varias' ? 'hidden' : ''}><label for="ca">Autor</label><input id="ca" autocomplete="off" placeholder="Opcional" value="${esc(CD.a)}"></div>
  <p class="mute small" id="ncitas" role="status"></p><button class="btn pri" id="cbtn" disabled>Agregar cita</button></form>
  <div class="row2" style="margin-top:22px"><b>${plur(CI.list().length, 'cita guardada', 'citas guardadas')}</b>${CI.list().length > 3 ? '<button class="link" data-a="citas">Ver todas</button>' : ''}</div><div id="clist">${citaRows(CI.list().slice(0, 3).map((c, i) => [c, i]))}</div>
  <label>Tamaño en pantalla</label>${seg('citaT', [['p', 'Pequeño'], ['m', 'Mediano'], ['g', 'Grande']], S.set.citaT || 'm', 'citat')}
  <h2>Apariencia</h2><p class="mute">Si notas lenta la app al desplazarte, usa el cristal ligero.</p>${seg('glass', [['completo', 'Cristal completo'], ['ligero', 'Ligero']], S.set.glass || 'completo', 'cristal')}
  <h2>Metas</h2><p class="mute">Un día cuenta para tu racha al llegar a las páginas o a los minutos, lo que ocurra primero.</p>
  <div class="two"><div><label for="gp">Páginas al día</label><input id="gp" data-set="goalPages" type="number" inputmode="numeric" min="1" value="${s.goalPages}"></div><div><label for="gm">Minutos al día</label><input id="gm" data-set="goalMin" type="number" inputmode="numeric" min="1" value="${s.goalMin}"></div></div><label for="gy">Libros al año</label><input id="gy" data-set="goalYear" type="number" inputmode="numeric" min="1" value="${s.goalYear}">
  <h2>Carpeta de libros</h2>${DEMO ? '<p class="mute">La app instalada puede guardar tus ePub y PDF en una carpeta del teléfono, ordenados por autor.</p>' : !FO.supported() ? '<p class="mute">Este navegador no permite usar carpetas. Abre la app en Chrome 132 o posterior, en Android o computadora.</p>' : FO.name() ? `<p>Carpeta: <b>${esc(FO.name())}</b></p><p class="mute">Cada archivo se copia ahí como Autor/Título. Si cambias el título, el autor o los metadatos, la copia se actualiza.</p>${FO.pending().length ? `<p class="note">${plur(FO.pending().length, 'archivo falta', 'archivos faltan')} por copiar a la carpeta.</p>` : ''}<div class="btns">${FO.pending().length ? '<button class="btn pri" data-a="fosync">Copiar ahora</button>' : ''}<button class="btn" data-a="foscan">Buscar libros nuevos en la carpeta</button><button class="btn" data-a="fopick">Cambiar carpeta</button><button class="btn bad" data-a="foforget">Dejar de usarla</button></div><details class="note"><summary><b>Enviar al Kindle con KOReader</b></summary><ol style="padding-left:20px;margin:10px 0 0"><li>Una sola vez: instala en el Kindle el complemento <a href="https://github.com/kaikozlov/localsend.koplugin/releases" target="_blank" rel="noopener">LocalSend para KOReader</a>, y LocalSend en el teléfono.</li><li>Conecta ambos a la misma red Wi-Fi.</li><li>En KOReader abre Menú, Red, LocalSend y pulsa «Start server».</li><li>En la ficha del libro pulsa «Enviar a otra app», elige LocalSend y luego tu Kindle. Para enviar varios, abre LocalSend y elige tu carpeta de libros.</li></ol></details>` : '<p class="mute">Guarda tus ePub y PDF en una carpeta del teléfono, ordenados por autor, para enviarlos al Kindle u otras apps. Crea antes una, por ejemplo Libros dentro de Documentos: Android no deja elegir Descargas completa.</p><button class="btn pri" data-a="fopick">Elegir carpeta</button>'}
  <h2>Editar un ePub suelto</h2><p class="mute">Cambia los metadatos y la portada de un archivo y descárgalo, sin agregarlo a tu biblioteca.</p><button class="btn" data-a="epubfile">Elegir ePub</button>
  <h2>Copia de seguridad</h2><p class="mute">Para pasar todo a otro dispositivo: guarda la copia aquí, envíala (por Drive, correo o cable) y ábrela allá con «Cargar copia». Si ya hay libros, se combinan sin duplicarse.</p><div class="btns"><button class="btn pri" data-a="exportall">Guardar copia completa</button><button class="btn" data-a="export">Solo datos, sin archivos</button><button class="btn" data-a="import">Cargar copia</button></div><p class="mute small">La completa incluye tus ePub y PDF. ${s.lastBackup ? 'Última copia: ' + new Date(s.lastBackup).toLocaleDateString('es', { dateStyle: 'medium' }) + '.' : 'Aún no has guardado ninguna.'}</p>
  <h2>Traer libros de Goodreads</h2><p class="mute">Abre <a href="https://www.goodreads.com/review/import" target="_blank" rel="noopener">la página de exportación</a> en un navegador (mejor en computadora; la app de Goodreads no la tiene), pulsa Export Library y descarga el archivo. Después elígelo aquí.</p><div class="btns"><button class="btn" data-a="goodreads">Elegir archivo de Goodreads</button></div>
  ${!sinPortada().length && !sinSesiones().length && !faltan().length ? '' : `<h2>Completar tus libros</h2>
  ${!DEMO && faltan().length ? `<p class="mute">${plur(faltan().length, 'libro no tiene', 'libros no tienen')} portada o sinopsis. La búsqueda automática los recorre todos; deja la app abierta.</p><button class="btn pri" data-a="fill" id="bfill">${filling ? 'Detener' : 'Buscar automáticamente'}</button><p class="mute small" id="fillp" role="status" style="margin-top:8px"></p>` : ''}
  ${sinPortada().length ? `<p class="mute" style="margin-top:16px">${plur(sinPortada().length, 'libro sigue', 'libros siguen')} sin portada. Elígelas tú, un libro tras otro.</p><button class="btn" data-a="qcov">Elegir portadas</button>` : ''}
  ${sinSesiones().length ? `<p class="mute" style="margin-top:20px">${plur(sinSesiones().length, 'libro terminado no tiene', 'libros terminados no tienen')} sesiones de lectura.</p><button class="btn" data-a="qses">Agregar sesiones</button>` : ''}`}
  ${DEMO ? '<div class="note">Estás en la versión de prueba. La búsqueda en línea y la sincronización entre dispositivos funcionan en la app instalada.</div>' : `
  <h2>Sincronizar dispositivos</h2><p class="mute">Usa una cuenta gratuita de GitHub: tus datos se guardan en un gist secreto (cualquiera que tenga su enlace podría verlo). Crea un token clásico con solo el permiso «gist» y pégalo en cada dispositivo. Los archivos ePub y PDF no se sincronizan.</p>
  <a class="link" href="https://github.com/settings/tokens/new?scopes=gist&description=Lectura" target="_blank" rel="noopener">Crear el token en GitHub</a>
  <label for="tok">Token</label><input id="tok" type="password" autocomplete="off" value="${s.token ? '••••••••' : ''}" placeholder="ghp_…"><p class="mute small" style="margin-top:6px">Se guarda solo en este dispositivo.</p>
  <div class="btns"><button class="btn pri" data-a="sync">Sincronizar ahora</button>${s.token ? '<button class="btn bad" data-a="unsync">Desconectar</button>' : ''}</div><p class="mute small">${s.lastSync ? 'Última vez: ' + new Date(s.lastSync).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' }) : ''}</p>
  <h2>Fuentes de datos</h2><p class="mute">Open Library funciona sin clave. Con una clave gratuita de Google Books aparecen más libros y sinopsis en español.</p><ol class="mute" style="padding-left:20px"><li>Entra con tu cuenta de Google y crea un proyecto: <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">abrir</a>.</li><li>Pulsa «Habilitar» en Books API: <a href="https://console.cloud.google.com/apis/library/books.googleapis.com" target="_blank" rel="noopener">abrir</a>.</li><li>En Credenciales, crea una «Clave de API»: <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener">abrir</a>. Si pide una restricción, elige «Books API». Copia la clave y pégala aquí.</li></ol><label for="gk">Clave de Google Books</label><input id="gk" autocomplete="off" value="${esc(s.gkey || '')}" placeholder="AIza…"><div class="btns"><button class="btn" data-a="testkey">Guardar y probar</button></div>`}<p class="mute small" style="margin-top:32px">Versión ${VER}</p>`;
}
const faltan = () => books().filter(b => !(b.thumb || b.coverUrl) || !b.synopsis);
let filling = false;
async function fillAll() {
  // Pausa entre libros para respetar a los catálogos gratuitos.
  filling = true; route(); const l = faltan(); let n = 0, i = 0, fails = 0; const say = t => { const p = $('#fillp'); if (p) p.textContent = t; };
  for (const x of l) {
    if (!filling) break; say(`${++i} de ${l.length}: ${x.title}`);
    try {
      const r = await lookup(x), b = book(x.id); fails = 0;
      if (r && b) { let ch = false; for (const k of ['coverUrl', 'synopsis', 'isbn', 'publisher', 'published', 'language', 'pages', 'subjects']) if (r[k] && (Array.isArray(r[k]) ? r[k].length && !b[k]?.length : !b[k]) && !(k === 'coverUrl' && b.thumb) && !(k === 'pages' && b.format === 'audio')) { b[k] = r[k]; ch = true; } if (ch) { await save('books', b); n++; } }
    } catch { if (++fails >= 4) { filling = false; toast('El catálogo dejó de responder. Continúa más tarde desde Ajustes.'); break; } }
    await new Promise(r => setTimeout(r, 1200));
  }
  filling = false; if (location.hash === '#ajustes') route(); if (fails < 4) toast(`${plur(n, 'ficha completada', 'fichas completadas')}.`);
}
let GR = null;
async function grSheet(f) {
  try {
    const l = parseGR(await f.text()), key = b => norm(b.title) + '|' + norm(b.author.split(',')[0]), have = books(), byI = new Map(have.filter(b => b.isbn).map(b => [b.isbn, b])), byK = new Map(have.map(b => [key(b), b]));
    GR = l.map(b => ({ b, old: book(b.id) || byI.get(b.isbn) || byK.get(key(b)) })); const c = k => l.filter(b => b.status === k).length, nuevos = GR.filter(x => !x.old).length;
    openSheet('Traer de Goodreads', `<div class="in"><p class="big">${plur(l.length, 'libro', 'libros')}</p><p>${Object.keys(ST).filter(c).map(k => `${ST[k]}: ${c(k)}`).join(' · ')}</p><p class="mute">${plur(l.filter(b => b.rating).length, 'libro con puntuación', 'libros con puntuación')} y ${plur(l.filter(b => b.review).length, 'reseña', 'reseñas')}. Tus estantes personales entran como géneros.</p>${nuevos < l.length ? `<p class="note">${plur(l.length - nuevos, 'libro ya está', 'libros ya están')} en tu biblioteca: solo se rellenarán sus datos vacíos.</p>` : ''}<div class="foot"><button class="btn pri" data-a="grok">Traer ${plur(l.length, 'libro', 'libros')}</button></div></div>`);
  } catch (e) { toast(e.message); }
}
let cur = '', reader = null;
function route() {
  const h = location.hash.slice(1) || 'estanteria', m = h.match(/^(libro|leer)-(.+)$/);
  if (reader && !h.startsWith('leer-')) { const r = reader; reader = null; r.close(); }
  if (m?.[1] === 'leer') { if (!reader) startReader(m[2]); return; }
  if (h !== cur) scrollTo(0, 0); cur = h;
  const v = m || h === 'biblioteca' ? 'estanteria' : h === 'resumen' ? 'estadisticas' : h, est = !m && !['biblioteca', 'resumen', 'calendario', 'hoy', 'estadisticas', 'ajustes'].includes(h); V.classList.toggle('sh1', est); V.classList.toggle('hy', h === 'hoy'); $$('#nav a').forEach(a => a.getAttribute('href') === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('#nav').style.setProperty('--n', Math.max(0, $$('#nav a').findIndex(a => a.hasAttribute('aria-current')))); V.classList.toggle('est', h === 'estadisticas');
  const ab = m ? book(m[2]) : h === 'hoy' ? leyendo()[0] : null; CR.ambiente(ab && (ab.thumb || (/^https:\/\//.test(ab.coverUrl || '') && !DEMO ? ab.coverUrl : '')));
  m ? vLibro(m[2]) : ({ biblioteca: vBib, estadisticas: vStats, ajustes: vAj, hoy: vHoy, calendario: () => vCal(V, { ico, esc, cover, ymd, nf, hm, tramo, openSheet, logSheet }), resumen: () => RE.vista(V, { ico, esc, toast, download }) }[h] || (() => vShelf(V, { ico, esc, cover, ST })))();
  if ($('#fcita')) drawCD();
}
addEventListener('hashchange', () => { if (sheet.open) sheet.close(); route(); });

/* ---------- Registrar avance ---------- */
async function applyLog(b, { to, pages, minutes, date, note, loc }) {
  const from = b.pct || 0, prev = structuredClone(b), last = sessions().filter(s => s.bookId === b.id).reduce((a, s) => s.date > a ? s.date : a, '');
  to = Math.min(100, Math.max(0, to));
  const s = { id: uid(), bookId: b.id, date, ts: Date.now(), from, to, pages: Math.max(0, Math.round((pages || 0) * 10) / 10), minutes: Math.max(0, Math.round((minutes || 0) * 10) / 10), note: note || '' };
  await save('sessions', s);
  if (date >= last || to > from) b.pct = to;
  if (loc) b.loc = loc;
  if (b.status !== 'leyendo') { if (b.status === 'terminado') { b.finished = ''; } b.status = 'leyendo'; }
  b.started ||= date;
  const fin = b.pct >= 99.95; if (fin) { b.pct = 100; b.status = 'terminado'; b.finished = date; }
  await save('books', b); persist();
  return { fin, undo: async () => { await save('sessions', { id: s.id, deleted: true }); await save('books', prev); route(); } };
}
function finishSheet(b) { openSheet('Terminaste el libro', `<div class="in"><p><b>${esc(b.title)}</b></p><p class="mute">¿Cuántas estrellas le das?</p><div data-id="${b.id}">${starBtns(b.rating || 0, 'ratefin')}</div><label for="frev">Reseña</label><textarea id="frev" placeholder="Opcional">${esc(b.review)}</textarea><div class="foot"><button class="btn pri" data-a="finok" data-id="${b.id}">Listo</button></div></div>`); }

/* ---------- Sesiones a mano y portadas ---------- */
const sinPortada = () => books().filter(b => !b.thumb && !b.coverUrl);
const sinSesiones = () => { const c = new Set(sessions().map(s => s.bookId)); return books().filter(b => b.status === 'terminado' && !c.has(b.id)).sort((a, b) => (b.finished || '').localeCompare(a.finished || '')); };
let Q = null, SE = {}, CB = null; // Q: recorrido libro por libro { f, ids, i }
const qHead = () => Q ? `<p class="mute small">Libro ${Q.i + 1} de ${Q.ids.length}</p>` : '', qSkip = () => Q ? '<button type="button" class="btn" data-a="qnext">Omitir</button>' : '';
function qStart(f, l) { if (!l.length) return; Q = { f, ids: l.map(b => b.id), i: 0 }; f(Q.ids[0]); onSheetClose = () => { Q = null; route(); }; }
function qNext() { if (!Q) { sheet.close(); return; } while (++Q.i < Q.ids.length && !book(Q.ids[Q.i])); if (Q.i >= Q.ids.length) { sheet.close(); toast('Llegaste al último libro.'); } else Q.f(Q.ids[Q.i]); }
/* Toda sesión va de una posición a otra. La posición se guarda en % y se muestra en páginas o minutos según el total del libro. */
const orden = (a, b) => a.date.localeCompare(b.date) || (a.ts || 0) - (b.ts || 0);
const serie = id => sessions().filter(s => s.bookId === id && s.to != null).sort(orden);
const total = b => b.format === 'audio' ? b.minutes || 0 : b.pages || 0;
const aUni = (b, p) => Math.round((p || 0) / 100 * total(b)); // % -> página o minuto
const posTxt = (b, p) => !total(b) ? `${nf(p, 1)} %` : b.format === 'audio' ? `${hm(aUni(b, p))} de ${hm(total(b))}` : `Página ${aUni(b, p)} de ${total(b)}`;
// Dónde iba el libro en una fecha: la última sesión hasta ese día, sin importar cuánto tiempo haya pasado.
function posEn(b, date, sid) {
  const l = serie(b.id).filter(s => s.id !== sid), me = sid && sessions().find(s => s.id === sid), prev = l.filter(s => me ? orden(s, me) < 0 : s.date <= date).pop();
  if (!sid && b.status !== 'terminado' && !l.some(s => s.date > date)) return b.pct || 0;
  return prev ? prev.to : 0;
}
// Si cambia el total, se conserva la página o el minuto, no el porcentaje.
async function setTotal(b, n) {
  const k = b.format === 'audio' ? 'minutes' : 'pages', old = b[k] || 0; if (!n || n === old) return; b[k] = n; if (k === 'pages') b.pagesEst = false;
  if (!old || b.status === 'terminado') return; const f = p => p == null ? p : Math.min(100, p * old / n);
  b.pct = f(b.pct || 0); for (const s of sessions().filter(s => s.bookId === b.id)) { s.from = f(s.from); s.to = f(s.to); await save('sessions', s); }
}
const UNI = { fisico: [['uni', 'Página'], ['pct', '%'], ['mas', '+ Páginas']], ebook: [['pct', '%'], ['uni', 'Página'], ['mas', '+ Páginas']], audio: [['uni', 'Minuto'], ['pct', '%'], ['mas', '+ Minutos']] };
const fld = (id, t, v = '', ex = 'inputmode="decimal"', ty = 'text') => `<div><label for="ss-${id}">${t}</label><input id="ss-${id}" type="${ty}" autocomplete="off" value="${esc(v)}" ${ex}></div>`;
const logSheet = (id, minutes, date) => { const b = book(id) || leyendo()[0] || books().find(b => b.status !== 'terminado'); b ? sesSheet(b.id, '', { log: true, minutes, date }) : addSheet(); };
function sesSheet(id, sid, o = {}) {
  const b = book(id), s = sid && sessions().find(x => x.id === sid); if (!b || (sid && !s)) return;
  const ul = serie(id).pop(), u = UNI[b.format], def = b.logMode && u.some(m => m[0] === b.logMode) ? b.logMode : u[0][0];
  SE = { id, sid, dias: 'uno', uni: b.format === 'audio' && o.minutes ? 'mas' : def, log: o.log, v: { d: s?.date || o.date || (b.status === 'terminado' && b.finished) || ymd(), a: ul && ul.to < 99.95 && ul.date < ymd() ? addD(ul.date, 1) : b.started || '', z: b.finished || ymd(), n: s?.note || '', w: 't', m: b.format === 'audio' ? '' : s ? s.minutes || '' : o.minutes || '' } };
  if (s) { SE.from = s.from ?? posEn(b, s.date, sid); SE.to = s.to ?? (total(b) ? Math.min(100, SE.from + (b.format === 'audio' ? s.minutes || 0 : s.pages || 0) / total(b) * 100) : SE.from); SE.o = { from: SE.from, to: SE.to }; }
  else if (b.format === 'audio' && o.minutes && total(b)) SE.to = Math.min(100, posEn(b, ymd()) + o.minutes / total(b) * 100);
  const l = o.log ? books().filter(x => x.status !== 'terminado' || x.id === id).sort((a, b) => (b.status === 'leyendo') - (a.status === 'leyendo') || a.title.localeCompare(b.title, 'es')) : [];
  openSheet(s ? 'Editar sesión' : o.log ? 'Registrar avance' : 'Agregar sesión', `<form id="fses">${qHead()}${l.length > 1 ? `<label for="lb" class="vh">Libro</label><select id="lb">${l.map(x => `<option value="${x.id}" ${x.id === id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select>` : `<h3>${esc(b.title)}</h3><p class="mute">${esc(b.author)}${b.finished ? `<br>Terminado el ${fecha(b.finished)}` : ''}</p>`}<div id="sx"></div><p class="err" id="serr" role="alert"></p><div class="foot btns"><button class="btn pri">${o.log ? 'Guardar avance' : 'Guardar'}</button>${qSkip()}</div></form>`);
  drawSes();
  // Un ebook sin páginas en sus datos las toma del propio archivo.
  if (b.format !== 'audio' && !b.pages && b.hasFile && b.fileType === 'epub') get('files', b.id).then(openEpub).then(e => e.drm ? 0 : estimatePages(e)).then(async n => { if (!n || b.pages) return; b.pages = n; b.pagesEst = true; await save('books', b); if (SE.id === b.id && $('#sx')) { keep(); drawSes(); } }).catch(() => {});
}
const keep = () => { for (const k in SE.v) { const e = $('#ss-' + k); if (e) SE.v[k] = e.value; } };
const inicio = b => SE.from ?? posEn(b, SE.dias === 'uno' ? SE.v.d || ymd() : SE.v.a ? addD(SE.v.a, -1) : '0000-01-01');
function posIn(k, t, p, b) { // campo de posición en la unidad elegida
  if (SE.uni === 'pct') return fld(k, `${t} (%)`, p == null ? '' : String(Math.round(p * 10) / 10).replace('.', ','));
  if (b.format !== 'audio') return fld(k, `${t} página`, p == null || !total(b) ? '' : aUni(b, p), 'inputmode="numeric"');
  const m = p == null || !total(b) ? null : aUni(b, p);
  return `<fieldset><legend>${t}</legend><div class="hm"><input id="ss-${k}h" inputmode="numeric" autocomplete="off" aria-label="${t}: horas" value="${m == null ? '' : Math.floor(m / 60)}"><span>h</span><input id="ss-${k}" inputmode="numeric" autocomplete="off" aria-label="${t}: minutos" value="${m == null ? '' : m % 60}"><span>min</span></div></fieldset>`;
}
function drawSes() {
  const b = book(SE.id), a = b.format === 'audio', v = SE.v, d = `max="${ymd()}"`, uno = SE.dias === 'uno', f0 = inicio(b), T = total(b), to = SE.to ?? (!uno && b.status === 'terminado' ? 100 : null);
  const est = !a && b.pagesEst && !SE.sid, needT = !T || est;
  $('#sx').innerHTML = `${SE.sid ? '' : seg('smode', [['uno', 'Un día'], ['varios', 'Varios días']], SE.dias, 'smode')}
  ${SE.sid ? '' : `<div class="left"><span>${uno ? 'Te quedaste en' : 'Antes de esas fechas ibas en'}</span><b>${posTxt(b, f0)}</b>${T ? `<span>${nf(f0, 1)} %</span>` : ''}</div>`}
  ${seg('suni', UNI[b.format], SE.uni, 'suni')}
  <div class="two">${posIn('f', 'Desde', f0, b).replace('Desde página', 'Desde la página')}${SE.uni === 'mas' ? fld('t', a ? 'Minutos escuchados' : 'Páginas leídas', to == null || !T ? '' : aUni(b, to) - aUni(b, f0) || '', 'inputmode="numeric"') : posIn('t', 'Hasta', to, b).replace('Hasta página', 'Hasta la página')}</div>
  ${SE.uni === 'mas' && a && !uno ? '' : ''}${needT ? (a ? `<fieldset><legend>Duración total del audiolibro</legend><div class="hm"><input id="ss-th" inputmode="numeric" autocomplete="off" aria-label="Duración: horas"><span>h</span><input id="ss-tm" inputmode="numeric" autocomplete="off" aria-label="Duración: minutos"><span>min</span></div></fieldset>` : `<div>${fld('tp', est ? 'Páginas totales (estimadas del archivo)' : 'Páginas totales del libro', T || '', `inputmode="numeric" placeholder="${SE.uni === 'pct' ? 'Para convertir el % a páginas' : 'Hace falta para saber dónde vas'}"`)}</div>`) : ''}
  <p class="res" id="ssum" role="status"></p>
  <div class="two">${uno ? fld('d', 'Fecha', v.d, d, 'date') : fld('a', 'Desde el día', v.a, d, 'date') + fld('z', 'Hasta el día', v.z, d, 'date')}${a ? '' : fld('m', uno ? 'Tiempo (minutos)' : 'Tiempo total (horas)', v.m, 'inputmode="decimal" placeholder="Opcional"')}${uno ? '' : `<div><label for="ss-w">Días en que leías</label><select id="ss-w">${[['t', 'Todos los días'], ['s', 'Lunes a viernes'], ['f', 'Fines de semana']].map(([k, t]) => `<option value="${k}" ${v.w === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`}</div>
  <label for="ss-n">Nota</label><input id="ss-n" value="${esc(v.n)}" placeholder="Opcional" autocomplete="off">`;
  sesPreview();
}
const nn = i => { const v = $('#ss-' + i)?.value.trim() || ''; return !v ? 0 : /^\d+([.,]\d+)?$/.test(v) ? num(v) : NaN; }, vacio = i => !($('#ss-' + i)?.value.trim() || $(`#ss-${i}h`)?.value.trim());
const tot2 = b => { const T = total(b); if (b.format === 'audio') return T || nn('th') * 60 + nn('tm'); return $('#ss-tp') ? Math.round(nn('tp')) || T : T; };
function sesPos(b) { // lee Desde y Hasta y los pasa a %
  const T = tot2(b), a = b.format === 'audio', U = a ? 'minutos' : 'páginas', rd = k => SE.uni === 'pct' ? nn(k) : T ? (a ? nn(k + 'h') * 60 + nn(k) : nn(k)) / T * 100 : 0;
  if (SE.uni !== 'pct' && !T) return { err: a ? 'Indica cuánto dura el audiolibro.' : 'Indica cuántas páginas tiene el libro.' };
  const f0 = inicio(b); let from = rd('f'), to = SE.uni === 'mas' ? from + (T ? nn('t') / T * 100 : 0) : vacio('t') ? null : rd('t'); if (SE.uni === 'mas' && vacio('t')) to = null;
  if (isNaN(T) || isNaN(from) || (to != null && isNaN(to))) return { err: 'Usa solo números.' };
  if (vacio('f') || Math.abs(from - f0) < (SE.uni === 'pct' ? .051 : 50.01 / T)) { const df = f0 - from; if (SE.uni === 'mas' && to != null) to += vacio('f') ? f0 : df; from = f0; } // evita perder decimales al redondear
  if (from > 100.01 || (to || 0) > 100.05) return { err: SE.uni === 'pct' ? 'El porcentaje va de 0 a 100.' : a ? `El audiolibro dura ${hm(T)}.` : `El libro tiene ${T} páginas.` };
  if (to != null && to < from - 1e-6) return { err: `Terminas antes de donde empiezas. Revisa «Desde» y «Hasta».` };
  return { T, from, to: to == null ? null : Math.min(100, to), U };
}
const uds = (T, p) => Math.round(p / 100 * T);
function sesPlan() { // devuelve { err } o { l: sesiones, P }
  const b = book(SE.id), a = b.format === 'audio', P = sesPos(b); if (P.err) return P; const g = i => $('#ss-' + i)?.value || '', { T, from } = P, uno = SE.dias === 'uno', m = a ? 0 : nn('m') * (uno ? 1 : 60);
  if (isNaN(m)) return { err: 'Usa solo números.' }; if (P.to == null && !m) return { err: 'Escribe hasta dónde llegaste.', P: null };
  const to = P.to ?? from; if (to === from && !m) return { err: 'Es el mismo punto donde te quedaste.' };
  const mk = (date, x, y, min) => ({ date, from: x, to: y, pages: a ? 0 : uds(T, y) - uds(T, x), minutes: a ? uds(T, y) - uds(T, x) : min });
  if (uno) { const d = g('d'); if (!d || d > ymd()) return { err: 'Elige una fecha de hoy o anterior.' }; if (m > 1440) return { err: 'Un día tiene 1440 minutos.' }; return { l: [mk(d, from, to, m)], P: { ...P, to } }; }
  const x = g('a'), z = g('z'), w = g('w'); if (!x || !z) return { err: 'Elige el primer y el último día.', P: { ...P, to } }; if (x > z) return { err: 'El primer día va antes que el último.' }; if (z > ymd()) return { err: 'El último día no puede ser futuro.' };
  const ds = []; for (let d = x; d <= z; d = addD(d, 1)) { const k = dt(d).getDay(), fin = k === 0 || k === 6; if (w === 't' || (w === 'f') === fin) ds.push(d); if (ds.length > 400) return { err: 'El periodo es demasiado largo. Usa como máximo 400 días.' }; }
  if (!ds.length) return { err: 'En esas fechas no hay ningún día de los que elegiste.' }; if (m / ds.length > 1440 || (a && uds(T, to - from) / ds.length > 1440)) return { err: 'Es más tiempo del que cabe en esos días.' };
  const at = i => i === ds.length ? to : from + (to - from) * i / ds.length, ct = i => Math.round(m * i / ds.length);
  return { l: ds.map((d, i) => mk(d, at(i), at(i + 1), ct(i + 1) - ct(i))), P: { ...P, to } };
}
function sesPreview() {
  const R = $('#ssum'); if (!R) return; $('#serr').textContent = ''; const b = book(SE.id), a = b.format === 'audio', r = sesPlan(), P = r.P;
  if (!P) { R.textContent = !r.err || (vacio('t') && total(b)) ? '' : vacio('t') ? '' : r.err; R.hidden = !R.textContent; return; }
  const n = uds(P.T, P.to) - uds(P.T, P.from), q = P.to - P.from, adv = P.T ? `${a ? hm(n) : plur(n, 'página', 'páginas')} (${nf(q, 1)} %)` : `${nf(q, 1)} %`;
  R.hidden = false; R.textContent = !r.l ? `Avance: ${adv}.` : r.l.length > 1 || SE.dias === 'varios' ? `${plur(r.l.length, 'sesión', 'sesiones')} para repartir ${adv}. Es una estimación y cuenta para tus rachas y estadísticas.` : q ? `Avanzas ${adv}. Quedas en ${P.T ? (a ? `${hm(uds(P.T, P.to))} de ${hm(P.T)}` : `la página ${uds(P.T, P.to)} de ${P.T}`) + `, ${nf(P.to, 1)} %` : `${nf(P.to, 1)} %`}.` : 'Solo se guarda el tiempo; sigues en el mismo punto.';
}
// La posición del libro es siempre la de su última sesión.
function alDia(b, si = 0) { if (b.status === 'terminado') return; b.pct = serie(b.id).pop()?.to ?? si; delete b.loc; }
async function submitSes() {
  const { l, err } = sesPlan(); if (err) { $('#serr').textContent = err; $('#serr').scrollIntoView({ block: 'nearest' }); return; }
  const b = book(SE.id), a = b.format === 'audio', note = $('#ss-n').value.trim(), T = tot2(b); $('#fses .pri').disabled = true; b.logMode = SE.uni;
  const prev = structuredClone(b), prevS = structuredClone(sessions().filter(s => s.bookId === b.id)), hoyOk = ok(porDia()[ymd()]);
  if (T && T !== total(b)) await setTotal(b, T);
  if (SE.sid) {
    const s = sessions().find(x => x.id === SE.sid), same = Math.abs(l[0].from - SE.o.from) < 1e-9 && Math.abs(l[0].to - SE.o.to) < .051; // sin cambio de posición se respetan páginas y minutos originales
    Object.assign(s, { date: l[0].date, note }, same ? (a ? {} : { minutes: l[0].minutes }) : l[0]); await save('sessions', s); alDia(b, b.pct); await save('books', b); sheet.close(); route(); toast('Sesión actualizada.'); return;
  }
  const last = !serie(b.id).some(s => s.date > l.at(-1).date), g = l.length > 1 ? uid() : '', ids = [];
  for (const x of l) { const ts = Math.max(x.date === ymd() ? Date.now() : dt(x.date).getTime(), ...sessions().filter(s => s.bookId === b.id && s.date === x.date).map(s => (s.ts || 0) + 1)), s = { id: uid(), bookId: b.id, ...x, ts, note, man: true, ...(g && { g }) }; ids.push(s.id); await save('sessions', s); }
  if (!b.started || l[0].date < b.started) b.started = l[0].date;
  let fin = false;
  if (b.status === 'terminado') { if (!b.finished && SE.dias === 'varios') b.finished = l.at(-1).date; } // terminado sigue terminado
  else { if (last) { b.pct = l.at(-1).to; delete b.loc; b.status = 'leyendo'; fin = b.pct >= 99.95; } else if (b.status === 'pendiente') b.status = 'leyendo'; if (fin) { b.status = 'terminado'; b.pct = 100; b.finished = l.at(-1).date; } }
  await save('books', b); persist();
  const undo = async () => { for (const i of ids) await remove('sessions', i); for (const s of prevS) await save('sessions', s); await save('books', prev); route(); };
  if (Q) { qNext(); return; } sheet.close(); route(); if (fin) { finishSheet(b); return; }
  toast(l.length > 1 ? `${l.length} sesiones guardadas.` : !hoyOk && ok(porDia()[ymd()]) ? `Meta de hoy cumplida. Racha: ${plur(rachas(porDia()).c, 'día', 'días')}.` : last && b.status !== 'terminado' ? `Guardado. Vas en ${posTxt(b, b.pct).replace('Página', 'la página')}.` : 'Sesión guardada.', undo);
}
function covSheet(id) {
  const b = book(id); if (!b) return; CB = b;
  openSheet('Elegir portada', `<form id="fcov">${qHead()}<h3>${esc(b.title)}</h3><p class="mute" style="margin:4px 0 0">${esc(b.author)}</p><label for="cq">Buscar en línea</label><div class="sq"><input id="cq" type="search" enterkeyhint="search" autocomplete="off" value="${esc([b.title.split(/[:(]/)[0].trim(), b.author.split(',')[0]].join(' ').trim())}"><button class="btn pri">Buscar</button></div><div id="cres"></div><div class="foot btns"><button type="button" class="btn" data-a="covfile">Imagen del teléfono</button>${qSkip()}</div></form>`); loadCovers();
}
let covN = 0;
async function loadCovers(q) {
  const R = $('#cres'), my = ++covN, b = CB; if (DEMO) { R.innerHTML = '<p class="note">La búsqueda en línea está activa en la app instalada. Aquí puedes usar una imagen del teléfono.</p>'; return; }
  R.innerHTML = '<p class="load">Buscando portadas…</p>'; $('#cq').blur();
  try {
    const o = await coverOptions(b, q?.trim()), pic = l => `<div class="covs">${l.map(x => `<button type="button" data-a="covpick" data-u="${esc(x.url)}"><img src="${esc(x.small)}" alt="${esc(x.t || 'Portada')}" data-opt></button>`).join('')}</div>`;
    if (my !== covN || !$('#cres')) return;
    R.innerHTML = (o.es.length ? '<h4>En español</h4>' + pic(o.es) : '') + (o.otras.length ? '<h4>Otras ediciones</h4>' + pic(o.otras) : '') || '<p class="note">No encontré portadas. Prueba solo con el título, o usa una imagen del teléfono.</p>';
  } catch { if (my === covN && $('#cres')) R.innerHTML = `<p class="note">${navigator.onLine ? 'El catálogo no respondió. Inténtalo de nuevo en un momento.' : 'No tienes conexión.'}</p>`; }
}
// Quita del listado las imágenes que no existen o llegan vacías.
const dropOpt = i => { const g = i.closest('.covs'); i.parentElement.remove(); if (g && !g.children.length) { const h = g.previousElementSibling; g.remove(); if (h?.tagName === 'H4') h.remove(); const R = $('#cres'); if (R && !R.children.length) R.innerHTML = '<p class="note">No encontré portadas. Prueba solo con el título, o usa una imagen del teléfono.</p>'; } };
document.addEventListener('error', e => { if (e.target.matches?.('[data-opt]')) dropOpt(e.target); }, true);
document.addEventListener('load', e => { if (e.target.matches?.('[data-opt]') && e.target.naturalWidth < 40) dropOpt(e.target); }, true);
async function setCover(p) { const b = CB, prev = { thumb: b.thumb || '', coverUrl: b.coverUrl || '' }; Object.assign(b, p); await save('books', b); if (Q) { qNext(); return; } sheet.close(); route(); toast('Portada guardada.', async () => { Object.assign(b, prev); await save('books', b); route(); }); }
const queueA = {
  ses: t => sesSheet(t.id), sesed: t => sesSheet(t.id, t.s), cov: t => covSheet(t.id), qnext: qNext, qses: () => qStart(sesSheet, sinSesiones()), qcov: () => qStart(covSheet, sinPortada()),
  smode: t => { keep(); SE.dias = t.v; SE.from = SE.to = undefined; drawSes(); $(`#sheet [data-v=${t.v}]`)?.focus(); },
  suni: t => { keep(); const p = sesPos(book(SE.id)); if (!p.err) { SE.from = Math.abs(p.from - inicio(book(SE.id))) < 1e-9 ? SE.from : p.from; SE.to = p.to ?? undefined; } SE.uni = t.v; drawSes(); $(`#sheet [data-v=${t.v}]`)?.focus(); },
  covpick: t => setCover({ coverUrl: t.u, thumb: '' }), covfile: () => pickFile('image/*', async f => { try { await setCover({ thumb: await thumb(f) }); } catch { toast('No se pudo leer esa imagen.'); } })
};

/* ---------- Agregar y editar libros ---------- */
let target = null, results = [], stream = null;
function addSheet() {
  target = null;
  openSheet('Agregar un libro', `<div class="in"><form id="fsearch" style="padding:0"><label for="sq">Buscar por título, autor o ISBN (solo ediciones en español)</label><input id="sq" type="search" enterkeyhint="search" autocomplete="off"><div class="btns"><button class="btn pri">Buscar en línea</button>${'BarcodeDetector' in window && navigator.mediaDevices && !DEMO ? '<button type="button" class="btn" data-a="scan">Escanear código</button>' : ''}</div></form><div id="sres"></div><h2>Sin buscar</h2><div class="btns"><button class="btn" data-a="pickfile">Abrir ePub o PDF</button><button class="btn" data-a="manual">Escribir los datos</button></div></div>`);
}
async function doSearch(q) {
  const R = $('#sres'); if (!q.trim()) return; R.innerHTML = '<p class="load">Buscando…</p>';
  if (DEMO) { R.innerHTML = '<p class="note">La búsqueda en línea está activa en la app instalada. En esta versión de prueba puedes abrir un ePub o PDF, o escribir los datos.</p>'; return; }
  try {
    const { list, warn } = await search(q.trim()); if (!$('#sres')) return; results = list;
    $('#sres').innerHTML = (warn ? `<p class="err">${warn}</p>` : '') + (list.length ? list.map((r, i) => `<button class="item" data-a="pick" data-i="${i}">${cover({ ...r, coverUrl: r.small })}<div><h3>${esc(r.title)}</h3><p>${esc(r.author)}</p><p>${esc([r.publisher, r.published, r.language && idioma(r.language)].filter(Boolean).join(' · '))}</p></div><span></span></button>`).join('') : `<p class="note">${warn ? '' : 'No hubo ediciones en español. '}Prueba solo con el título, o escribe los datos a mano.</p>`);
  } catch (e) { if ($('#sres')) $('#sres').innerHTML = `<p class="note">${navigator.onLine ? 'El catálogo no respondió. Inténtalo de nuevo en un momento.' : 'No tienes conexión. Puedes escribir los datos ahora y completarlos después.'}</p>`; }
}
async function scan() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    $('#sres').innerHTML = '<video class="scan" autoplay playsinline muted></video><p class="mute small">Apunta al código de barras de la contraportada.</p>';
    const v = $('.scan'), det = new BarcodeDetector({ formats: ['ean_13'] }), stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; }; v.srcObject = stream; onSheetClose = stop;
    while (stream && v.isConnected) { await new Promise(r => setTimeout(r, 250)); const c = v.readyState > 1 ? (await det.detect(v)).find(c => /^97[89]/.test(c.rawValue)) : null; if (c) { stop(); navigator.vibrate?.(60); $('#sq').value = c.rawValue; return doSearch(c.rawValue); } } stop();
  } catch { toast('No se pudo usar la cámara. Revisa el permiso o escribe el ISBN.'); }
}
const blank = () => ({ id: uid(), title: '', author: '', format: 'fisico', language: 'es', status: 'pendiente', pct: 0, rating: 0, subjects: [], quotes: [], added: Date.now() });
let ED = null; // { b, isNew, blob, type, thumb }
function editSheet(b, o = {}) {
  ED = { b: structuredClone(b), ...o }; const x = ED.b, i = (k, t, ex = '') => `<label for="e-${k}">${t}</label><input id="e-${k}" value="${esc(x[k] || '')}" ${ex}>`;
  openSheet(o.isNew ? 'Nuevo libro' : 'Editar libro', `<form id="fedit"><label>Formato</label>${seg('format', Object.entries(FMT), x.format)}${o.isNew ? `<label>Estado</label>${seg('status', [['pendiente', 'Por leer'], ['leyendo', 'Leyendo'], ['terminado', 'Terminado']], x.status)}` : ''}
  <div class="fich" style="margin-top:16px"><div id="ecov">${cover(x)}</div><div><button type="button" class="btn" data-a="ecover">Cambiar portada</button></div></div>
  ${i('title', 'Título', 'required')}${i('author', 'Autor', 'placeholder="Separa varios con comas"')}<div class="two"><div>${i('pages', 'Páginas', 'inputmode="numeric"')}</div><div>${i('published', 'Fecha de publicación')}</div></div>
  <div id="eaud" ${x.format === 'audio' ? '' : 'hidden'}><div class="two"><div><label for="e-dh">Duración: horas</label><input id="e-dh" inputmode="numeric" value="${x.minutes ? Math.floor(x.minutes / 60) : ''}"></div><div><label for="e-dm">Minutos</label><input id="e-dm" inputmode="numeric" value="${x.minutes ? Math.round(x.minutes % 60) : ''}"></div></div>${i('narrator', 'Narración')}</div>
  <div class="two"><div>${i('isbn', 'ISBN')}</div><div>${i('language', 'Idioma', 'placeholder="es"')}</div><div>${i('series', 'Serie')}</div><div>${i('seriesIndex', 'Número en la serie')}</div></div>${i('publisher', 'Editorial')}
  <label for="e-subjects">Géneros</label><input id="e-subjects" value="${esc((x.subjects || []).join(', '))}" placeholder="Separa con comas"><label for="e-synopsis">Sinopsis</label><textarea id="e-synopsis">${esc(x.synopsis)}</textarea>
  ${o.isNew ? '' : `<div class="two"><div><label for="e-started">Empezado</label><input type="date" id="e-started" value="${esc(x.started)}"></div><div><label for="e-finished">Terminado</label><input type="date" id="e-finished" value="${esc(x.finished)}"></div></div>`}<p class="err" id="eerr" role="alert"></p><div class="foot"><button class="btn pri">${o.isNew ? 'Agregar a la biblioteca' : 'Guardar cambios'}</button></div></form>`);
}
const readForm = () => { const o = {}; for (const k of ['title', 'author', 'published', 'isbn', 'language', 'series', 'seriesIndex', 'publisher', 'synopsis']) o[k] = $('#e-' + k)?.value.trim() || ''; o.subjects = $('#e-subjects').value.split(',').map(s => s.trim()).filter(Boolean); return o; };
async function submitEdit() {
  if (FO.name() && (ED.blob || ED.b.hasFile)) await FO.request();
  const b = ED.b, oldP = b.pages, oldM = b.minutes; Object.assign(b, readForm());
  if (!b.title) { $('#eerr').textContent = 'Escribe el título.'; return; }
  b.format = segV('format'); b.pages = Math.round(num($('#e-pages').value)); b.minutes = num($('#e-dh').value) * 60 + num($('#e-dm').value); b.narrator = $('#e-narrator').value.trim();
  if (b.pages !== oldP) { const n = b.pages; b.pages = oldP; if (n && b.format !== 'audio') await setTotal(b, n); else b.pages = n; b.pagesEst = false; }
  if (b.format === 'audio' && b.minutes !== oldM) { const n = b.minutes; b.minutes = oldM; if (n) await setTotal(b, n); else b.minutes = n; }
  if (ED.isNew) { setStatus(b, segV('status')); } else { b.started = $('#e-started').value; b.finished = $('#e-finished').value; }
  if (ED.blob) { b.hasFile = true; b.fileType = ED.type; try { await put('files', b.id, ED.blob); } catch { $('#eerr').textContent = 'No hay espacio en el dispositivo para guardar el archivo.'; return; } }
  await save('books', b); persist(); const isNew = ED.isNew; sheet.close(); if (isNew) { location.hash = 'libro-' + b.id; toast('Libro agregado.'); } route();
}
function setStatus(b, st) { b.status = st; if (st === 'leyendo') { b.started ||= ymd(); if (b.pct >= 100) b.pct = 0; b.finished = ''; } if (st === 'terminado') { b.pct = 100; b.finished ||= ymd(); } if (st === 'pendiente') { b.pct = 0; b.started = b.finished = ''; delete b.loc; } }
function pickFile(accept, f) { const i = document.createElement('input'); i.type = 'file'; if (accept) i.accept = accept; i.hidden = true; i.onchange = () => { if (i.files[0]) f(i.files[0]); i.remove(); }; document.body.append(i); i.click(); }
async function fileInfo(file) {
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer()), sig = String.fromCharCode(...head);
  if (sig.startsWith('PK')) { const e = await openEpub(file), c = await coverBlob(e); return { type: 'epub', drm: e.drm, meta: { ...readMeta(e), pages: e.drm ? 0 : await estimatePages(e), pagesEst: true }, thumb: c && await thumb(c).catch(() => '') }; }
  if (sig === '%PDF-') { const d = await loadPdf(file), m = (await d.getMetadata().catch(() => ({}))).info || {}, c = await renderPdf(d, 1, 420), r = { type: 'pdf', meta: { title: m.Title || '', author: /^(anonymous|unknown|user|admin)$/i.test(m.Author || '') ? '' : m.Author || '', pages: d.numPages }, thumb: await thumb(await new Promise(r => c.toBlob(r))).catch(() => '') }; d.destroy(); return r; }
  throw new Error('Elige un archivo ePub o PDF.');
}
async function importFile(file, b) {
  toast('Leyendo el archivo…');
  try {
    const x = await fileInfo(file); $('#toast').classList.remove('on');
    if (x.drm) toast('Este ePub tiene DRM: podrás registrarlo, pero no leerlo ni editarlo aquí.');
    if (b) { try { await put('files', b.id, file); } catch { return toast('No hay espacio en el dispositivo para guardar el archivo.'); } b.hasFile = true; b.fileType = x.type; await FO.touch(b.id); delete b.loc; if (!b.pages) { b.pages = x.meta.pages; b.pagesEst = x.meta.pagesEst; } b.thumb ||= x.thumb; for (const k of ['synopsis', 'isbn', 'publisher', 'published', 'language']) b[k] ||= x.meta[k]; await save('books', b); persist(); route(); return; }
    editSheet({ ...blank(), ...x.meta, title: x.meta.title || file.name.replace(/\.\w+$/, '').replace(/_/g, ' '), format: 'ebook', thumb: x.thumb || '' }, { isNew: true, blob: file, type: x.type });
  } catch (e) { toast(e.message || 'No se pudo abrir el archivo.'); }
}
async function pick(r) {
  $('#sres').innerHTML = '<p class="load">Cargando la ficha…</p>'; try { r = await details(r); } catch {}
  if (!sheet.open) return;
  const { src, work, ed, small, ...m } = r;
  if (target) {
    const b = structuredClone(target); let n = 0; for (const k in m) if (m[k] && (Array.isArray(b[k]) ? !b[k].length : !b[k])) { b[k] = m[k]; n++; }
    editSheet(b); toast(n ? `Se completaron ${plur(n, 'campo', 'campos')}. Revisa y guarda.` : 'Este libro ya tenía todos los datos.');
  } else editSheet({ ...blank(), ...m }, { isNew: true });
}

/* ---------- Editor de ePub ---------- */
let EP = null;
async function epubSheet(blob, b) {
  try {
    const e = await openEpub(blob); if (e.drm) throw new Error('Este ePub tiene DRM y no se puede modificar.');
    const m = readMeta(e), c = await coverBlob(e); EP = { e, b, cover: null }; const t = c ? await thumb(c).catch(() => '') : '';
    const i = (k, l) => `<label for="e-${k}">${l}</label><input id="e-${k}" value="${esc(m[k])}">`;
    openSheet('Metadatos del ePub', `<form id="fepub"><p class="mute">Los cambios se escriben dentro del archivo, así que los verás en cualquier lector.</p><div class="fich"><div id="ecov">${cover({ ...m, thumb: t })}</div><div><button type="button" class="btn" data-a="epcover">Cambiar portada</button>${b ? '<button type="button" class="link" data-a="epfill">Usar los datos de mi biblioteca</button>' : ''}</div></div>
    ${i('title', 'Título')}${i('author', 'Autor')}<div class="two"><div>${i('series', 'Serie')}</div><div>${i('seriesIndex', 'Número en la serie')}</div><div>${i('published', 'Fecha de publicación')}</div><div>${i('language', 'Idioma')}</div></div>${i('publisher', 'Editorial')}${i('isbn', 'ISBN')}<label for="e-subjects">Géneros</label><input id="e-subjects" value="${esc(m.subjects.join(', '))}"><label for="e-synopsis">Sinopsis</label><textarea id="e-synopsis">${esc(m.synopsis)}</textarea><p class="err" id="eerr" role="alert"></p><div class="foot"><button class="btn pri">${b ? 'Guardar en el ePub' : 'Guardar y descargar'}</button></div></form>`);
  } catch (e) { toast(e.message); }
}
async function submitEpub() {
  const btn = $('#fepub .foot button'); btn.disabled = true; btn.textContent = 'Guardando…';
  try {
    if (EP.b && FO.name()) await FO.request();
    const m = readForm(), out = await writeEpub(EP.e, m, EP.cover), chk = readMeta(await openEpub(out)); if (chk.title !== (m.title || 'Sin título')) throw new Error('La comprobación del archivo falló; el original no se modificó.');
    const { b } = EP;
    if (b) { await put('files', b.id, out); await FO.touch(b.id); if (EP.cover) b.thumb = await thumb(EP.cover); Object.assign(b, m, { title: m.title || b.title }); await save('books', b); sheet.close(); route(); toast('ePub actualizado.'); }
    else { await download(out, (m.title || 'libro') + '.epub'); sheet.close(); }
  } catch (e) { $('#eerr').textContent = e.message; btn.disabled = false; btn.textContent = 'Intentar de nuevo'; }
}

/* ---------- Lector ---------- */
async function startReader(id) {
  const b = book(id), blob = b && await get('files', id); if (!blob) { toast('Este archivo no está en este dispositivo.'); location.replace(b ? '#libro-' + id : '#biblioteca'); return; }
  const back = () => { if (history.length > 1 && cur) history.back(); else location.hash = 'libro-' + id; };
  reader = await openReader(b, blob, {
    back, quote: async (t, p) => { b.quotes = [...(b.quotes || []), { t, p: `${nf(p)} % del libro`, ts: Date.now() }]; await save('books', b); toast('Cita guardada.'); },
    save: ({ loc }) => { if (loc) { b.loc = loc; save('books', b, true); } },
    close: async ({ loc, pct, from, fwd, minutes }) => {
      const adv = Math.min(fwd, Math.max(0, pct - from) || fwd);
      // Releer un libro terminado no lo reabre; hojear unos segundos no cuenta como sesión.
      if (b.status === 'terminado' || (minutes < .5 && adv < .01)) { b.loc = loc; await save('books', b); route(); return; }
      const r = await applyLog(b, { to: Math.max(pct, 0), pages: adv / 100 * (b.pages || 0), minutes, date: ymd(), loc }); route();
      if (r.fin) finishSheet(b); else toast(`Sesión guardada: ${hm(Math.max(1, minutes))}${adv && b.pages ? `, ${plur(Math.round(adv / 100 * b.pages), 'página', 'páginas')}` : ''}.`, r.undo);
    }
  });
  if (!location.hash.startsWith('#leer-')) { const r = reader; reader = null; r.close(); }
}

/* ---------- Acciones ---------- */
const A = {
  cita: () => CI.show(), citas: () => { cq = ''; citasSheet(); }, cmodo: t => { CD.m = t.v; CD.fijo = true; drawCD(); },
  citat: async (t, e) => { $$('button', e.parentElement).forEach(x => x.setAttribute('aria-pressed', x === e)); await setSet({ citaT: t.v }); },
  citaed: t => { cback = sheet.open; const c = CI.list()[+t.i]; openSheet('Editar cita', `<form id="fcited" data-i="${t.i}"><label for="cet">Texto</label><textarea id="cet">${esc(c.t)}</textarea><label for="cea">Autor</label><input id="cea" autocomplete="off" placeholder="Opcional" value="${esc(c.a)}"><div class="foot"><button class="btn pri">Guardar cambios</button></div></form>`); },
  citarm: async t => { cback = sheet.open; const old = CI.list(); if (cback && !await ask('¿Borrar esta cita?', 'Borrar cita', true)) return; await CI.store(old.filter((_, i) => i !== +t.i)); citasVer(); if (!cback) toast('Cita borrada.', async () => { await CI.store(old); route(); }); },
  ...shA, ...queueA, ...RE.actions, ...calA,
  cristal: async (t, e) => { $$('button', e.parentElement).forEach(x => x.setAttribute('aria-pressed', x === e)); await setSet({ glass: t.v }); CR.modo(t.v); },
  close: () => sheet.close(), add: addSheet, scan, log: t => logSheet(t.id), more: (_, e) => { $('.syn').classList.remove('cut'); e.remove(); },
  seg: (t, e) => { $$('button', e.parentElement).forEach(x => x.setAttribute('aria-pressed', x === e)); if (e.parentElement.dataset.name === 'format') $('#eaud').hidden = t.v !== 'audio'; },
  timer: async t => { if (S.set.timer) { const { id, start } = S.set.timer, m = Math.max(1, Math.round((Date.now() - start) / 60000)); await setSet({ timer: null }); route(); logSheet(id, m); } else { await setSet({ timer: { id: t.id, start: Date.now() } }); route(); toast('Cronómetro en marcha. Puedes cerrar la app.'); } },
  fst: t => { F.st = t.v; vBib(); }, manual: () => editSheet(blank(), { isNew: true }), pickfile: () => pickFile('.epub,.pdf,application/epub+zip,application/pdf', f => importFile(f)),
  pick: t => pick(results[+t.i]), edit: t => editSheet(book(t.id)), attach: t => pickFile('.epub,.pdf,application/epub+zip,application/pdf', f => importFile(f, book(t.id))),
  complete: t => { const b = book(t.id); addSheet(); target = b; $('.sh h2').textContent = 'Completar datos'; $$('.in>h2,.in>.btns', sheet).forEach(x => x.remove()); $('#sq').value = b.isbn || [b.title, b.author.split(',')[0]].join(' ').trim(); doSearch($('#sq').value); },
  ecover: () => pickFile('image/*', async f => { try { ED.b.thumb = await thumb(f); $('#ecov').innerHTML = cover(ED.b); } catch { toast('No se pudo leer esa imagen.'); } }),
  epcover: () => pickFile('image/*', async f => { try { $('#ecov').innerHTML = cover({ title: '', thumb: await thumb(f) }); EP.cover = f; } catch { toast('No se pudo leer esa imagen.'); } }),
  epfill: async () => { const b = EP.b; for (const k of ['title', 'author', 'series', 'seriesIndex', 'published', 'language', 'publisher', 'isbn', 'synopsis']) if (b[k]) $('#e-' + k).value = b[k]; if (b.subjects?.length) $('#e-subjects').value = b.subjects.join(', '); const own = await coverBlob(EP.e); if (!b.thumb && b.coverUrl && !own) { try { EP.cover = await fetchCover(b.coverUrl); $('#ecov').innerHTML = cover({ title: '', thumb: await thumb(EP.cover) }); } catch { toast('Datos copiados. La portada en línea no se pudo descargar; elige una imagen.'); return; } } toast('Datos copiados. Revisa y guarda.'); },
  epubedit: async t => epubSheet(await get('files', t.id), book(t.id)), epubfile: () => pickFile('.epub,application/epub+zip', f => epubSheet(f)),
  dl: async t => { const b = book(t.id); download(await get('files', t.id), b.title + '.' + b.fileType); },
  rmfile: async t => { if (await ask(`Se quitará el archivo de la app${FO.pathOf(book(t.id)) ? ' y su copia de tu carpeta' : ''}. La ficha y tus avances se conservan.`, 'Quitar archivo', true)) { const b = book(t.id); if (FO.pathOf(b)) await FO.request(); await FO.drop(b.id); await del('files', b.id); b.hasFile = false; await save('books', b); route(); } },
  rmbook: async t => { if (await ask(`Se eliminará el libro con sus sesiones, citas y archivo${FO.pathOf(book(t.id)) ? ', también de tu carpeta' : ''}. No se puede deshacer.`, 'Eliminar libro', true)) { if (FO.pathOf(book(t.id))) await FO.request(); await FO.drop(t.id); await remove('books', t.id); location.hash = 'estanteria'; toast('Libro eliminado.'); } },
  rmses: async t => { const s = sessions().find(s => s.id === t.id); if (!s) return;
    const gr = s.g ? sessions().filter(x => x.g === s.g) : [], v = gr.length > 1 ? await ask(`Esta sesión es parte de un periodo de ${gr.length} sesiones.`, 'Borrar todo el periodo', true, 'Solo esta') : await ask('¿Borrar esta sesión?', 'Borrar sesión', true); if (!v) return;
    const b = book(s.bookId), first = v === true && gr.length ? gr.sort(orden)[0] : s; for (const x of v === true && gr.length ? gr : [s]) await remove('sessions', x.id);
    if (b) { const era = b.status === 'terminado' && !s.man; if (era) { b.status = 'leyendo'; b.finished = ''; } alDia(b, first.from ?? b.pct ?? 0); await save('books', b); } const y = scrollY; route(); scrollTo(0, y); },
  rate: async t => { const b = book(location.hash.slice(7)), n = +t.n; b.rating = b.rating === n ? 0 : n; await save('books', b); const y = scrollY; route(); scrollTo(0, y); },
  ratefin: async (t, e) => { const p = e.parentElement.parentElement, b = book(p.dataset.id); b.rating = +t.n; await save('books', b); p.innerHTML = starBtns(b.rating, 'ratefin'); },
  finok: async t => { const b = book(t.id); b.review = $('#frev').value.trim(); await save('books', b); sheet.close(); route(); },
  quote: t => openSheet('Agregar una cita', `<form id="fquote" data-id="${t.id}"><label for="qt">Texto</label><textarea id="qt"></textarea><label for="qp">Página o capítulo</label><input id="qp" placeholder="Opcional"><div class="foot"><button class="btn pri">Guardar cita</button></div></form>`),
  rmquote: async t => { const b = book(t.id), [q] = b.quotes.splice(+t.i, 1); await save('books', b); route(); toast('Cita borrada.', async () => { b.quotes.splice(+t.i, 0, q); await save('books', b); route(); }); },
  export: async () => { await download(new Blob([JSON.stringify(dump())], { type: 'application/json' }), `lectura-copia-${ymd()}.json`); await setSet({ lastBackup: Date.now() }); route(); },
  exportall: async (_, e) => {
    e.disabled = true; e.textContent = 'Preparando…';
    try {
      const z = new JSZip(); z.file('datos.json', JSON.stringify(dump()), { compression: 'DEFLATE' });
      for (const b of books().filter(b => b.hasFile)) { const f = await get('files', b.id); if (f) z.file(`archivos/${b.id}.${b.fileType}`, f); }
      await download(await z.generateAsync({ type: 'blob' }), `lectura-copia-completa-${ymd()}.zip`); await setSet({ lastBackup: Date.now() }); toast('Copia guardada en tus descargas.');
    } catch { toast('No hubo memoria para la copia completa. Usa «Solo datos» y pasa los libros aparte.'); } route();
  },
  import: () => pickFile('', async f => {
    try {
      toast('Cargando la copia…'); let n, k = 0;
      if (new Uint8Array(await f.slice(0, 2).arrayBuffer())[0] === 0x50) {
        const z = await JSZip.loadAsync(f), d = z.file('datos.json'); if (!d) throw new Error('El archivo no es una copia de Lectura.');
        n = await merge(JSON.parse(await d.async('string')));
        for (const x of z.file(/^archivos\//)) { const m = x.name.match(/^archivos\/(.+)\.(epub|pdf)$/), b = m && book(m[1]); if (!b || b.hasFile) continue; await put('files', b.id, new Blob([await x.async('uint8array')], { type: m[2] === 'pdf' ? 'application/pdf' : 'application/epub+zip' })); b.hasFile = true; b.fileType = m[2]; await save('books', b, true); k++; }
      } else n = await merge(JSON.parse(await f.text()));
      persist(); route(); toast(n || k ? `Copia cargada. Tienes ${plur(books().length, 'libro', 'libros')}${k ? ` y ${plur(k, 'archivo recuperado', 'archivos recuperados')}` : ''}.` : 'Ya tenías todo lo que hay en esa copia.');
    } catch (e) { route(); toast(e instanceof SyntaxError ? 'El archivo no es una copia de Lectura.' : e.name === 'QuotaExceededError' ? 'No hay espacio suficiente en el dispositivo.' : e.message); }
  }),
  goodreads: () => pickFile('', grSheet), fill: () => { if (filling) { filling = false; $('#bfill').textContent = 'Deteniendo…'; } else fillAll(); },
  grok: async (_, e) => {
    e.disabled = true; e.textContent = 'Guardando…'; const l = GR; GR = null; let n = 0;
    for (const { b, old } of l) { if (!old) { await save('books', b); n++; continue; } let ch = false; for (const k of ['isbn', 'publisher', 'published', 'firstYear', 'series', 'seriesIndex', 'pages', 'rating', 'review', 'finished', 'subjects']) if (Array.isArray(b[k]) ? b[k].length && !old[k]?.length : b[k] && !old[k] && !(k === 'finished' && old.status !== 'terminado')) { old[k] = b[k]; ch = true; } if (ch) await save('books', old); }
    persist(); sheet.close(); F.st = F.fmt = F.q = ''; location.hash = 'estanteria'; route(); toast(`${plur(n, 'libro nuevo', 'libros nuevos')} en tu biblioteca.${DEMO ? '' : ' En Ajustes puedes buscar sus portadas y agregar sesiones.'}`);
  },
  testkey: async (_, e) => { const k = $('#gk').value.trim(); if (!k) return toast('Pega primero la clave.'); await setSet({ gkey: k }); e.disabled = true; e.textContent = 'Probando…'; const m = await testKey(k); toast(m || 'La clave funciona.'); e.disabled = false; e.textContent = 'Guardar y probar'; },
  sync: async (_, e) => { const v = $('#tok').value.trim(); if (v && !v.startsWith('•')) await setSet({ token: v, gistId: '' }); if (!S.set.token) return toast('Pega primero tu token de GitHub.'); e.disabled = true; e.textContent = 'Sincronizando…'; try { await sync(); toast('Todo sincronizado.'); } catch (x) { toast(x.message); } route(); },
  unsync: async () => { await setSet({ token: '', gistId: '', lastSync: 0 }); route(); toast('Este dispositivo ya no se sincroniza.'); },
  send: async t => { const b = book(t.id), f = new File([await get('files', b.id)], (b.title.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim() || 'libro') + '.' + b.fileType, { type: mimeOf(b) }); try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== 'AbortError') toast('No se pudo abrir el menú para compartir. Usa «Descargar».'); } },
  fopick: async () => { try { if (!await FO.choose()) toast('Falta el permiso para escribir en la carpeta.'); else await copyAll(); } catch (e) { if (e.name !== 'AbortError') toast('No se pudo usar esa carpeta. Prueba con otra.'); } route(); },
  fosync: async () => { if (await FO.request()) await copyAll(); else toast('Falta el permiso para escribir en la carpeta.'); route(); },
  foforget: async () => { if (await ask('La app dejará de copiar libros ahí. Los archivos que ya están en la carpeta no se borran.', 'Dejar de usarla')) { await FO.forget(); route(); } },
  foscan: async (_, e) => {
    if (!await FO.request()) return toast('Falta el permiso para leer la carpeta.'); e.disabled = true; e.textContent = 'Buscando…'; let n = 0, bad = 0;
    try {
      for (const { p, h } of await FO.scan()) {
        try {
          const f = await h.getFile(), x = await fileInfo(f), b = { ...blank(), ...x.meta, title: x.meta.title || f.name.replace(/\.\w+$/, '').replace(/_/g, ' '), format: 'ebook', thumb: x.thumb || '', hasFile: true, fileType: x.type };
          const old = books().find(o => !o.hasFile && ((b.isbn && o.isbn === b.isbn) || (norm(o.title) === norm(b.title) && norm(o.author.split(',')[0]) === norm(b.author.split(',')[0]))));
          const y = old ? Object.assign(old, { hasFile: true, fileType: x.type, thumb: old.thumb || b.thumb, pages: old.pages || b.pages }) : b; await put('files', y.id, new Blob([await f.arrayBuffer()], { type: mimeOf(y) })); await FO.link(y.id, p); await save('books', y); n++; e.textContent = `Agregando… ${n}`;
        } catch { bad++; }
      }
      toast(n || bad ? `${plur(n, 'libro agregado', 'libros agregados')}${bad ? `; ${plur(bad, 'archivo no se pudo leer', 'archivos no se pudieron leer')}` : ''}.` : 'No hay libros nuevos en la carpeta.');
    } catch { toast('No se pudo leer la carpeta. Puede que se haya movido o borrado.'); } persist(); route();
  },
  install: async () => { await installEv?.prompt(); installEv = null; route(); },
  cleardemo: async () => { for (const b of books().filter(b => b.demo)) await remove('books', b.id); route(); }
};
document.addEventListener('click', e => { const t = e.target.closest('[data-a]'); if (t && A[t.dataset.a]) A[t.dataset.a](t.dataset, t); });
document.addEventListener('submit', e => {
  e.preventDefault(); const id = e.target.id;
  if (id === 'fses') submitSes(); else if (id === 'fcita') addCitas(); else if (id === 'fcited') { const x = $('#cet').value.replace(/\s+/g, ' ').trim(), a = $('#cea').value.trim(), k = +e.target.dataset.i; if (x) CI.store(CI.list().map((c, i) => i === k ? { t: x, a } : c)).then(citasVer); } else if (id === 'fcov') loadCovers($('#cq').value); else if (id === 'fsearch') { $('#sq').blur(); doSearch($('#sq').value); } else if (id === 'fedit') submitEdit(); else if (id === 'fepub') submitEpub();
  else if (id === 'fquote') { const b = book(e.target.dataset.id), t = $('#qt').value.trim(); if (t) { b.quotes = [...(b.quotes || []), { t, p: $('#qp').value.trim(), ts: Date.now() }]; save('books', b).then(() => { sheet.close(); route(); }); } }
});
document.addEventListener('input', e => { const t = e.target; if (t.id.startsWith('sh-') && t.type === 'range') shIn(t); else if (t.id.startsWith('ss-')) sesPreview(); else if (t.id === 'ct') { CD.t = t.value; if (!CD.t.trim()) CD.fijo = false; if (!CD.fijo) CD.m = CI.several(CD.t) ? 'varias' : 'una'; drawCD(); } else if (t.id === 'ca') { CD.a = t.value; drawCD(); } else if (t.id === 'cqs') { cq = t.value; drawCS(); } else if (t.id === 'fq') { F.q = t.value; drawGrid(); }  });
document.addEventListener('change', async e => {
  const t = e.target; if (t.id.startsWith('sh-') && t.type !== 'range') return shIn(t);
  if (t.id === 'ffmt') { F.fmt = t.value; drawGrid(); } else if (t.id === 'fsort') { F.sort = t.value; drawGrid(); } else if (t.id === 'syear') { year = t.value; vStats(); }
  else if (t.id === 'ss-d' || t.id === 'ss-a') { const b = book(SE.id), p = sesPos(b), ig = !p.err && Math.abs(p.from - inicio(b)) < 1e-9; if (p.err || !ig) { sesPreview(); return; } keep(); if (p.to != null) SE.to = p.to; if (!SE.sid) SE.from = undefined; drawSes(); }
  else if (t.id.startsWith('ss-')) sesPreview();
  else if (t.id === 'lb') sesSheet(t.value, '', { log: true, date: SE.v.d });
  else if (t.id === 'bst') { const b = book(t.dataset.id); setStatus(b, t.value); await save('books', b); route(); if (t.value === 'terminado' && !b.rating) finishSheet(b); }
  else if (t.id === 'brev') { const b = book(t.dataset.id); b.review = t.value.trim(); await save('books', b); toast('Reseña guardada.'); }
  else if (t.dataset.set) { const n = Math.max(1, Math.round(num(t.value))); t.value = n; await setSet({ [t.dataset.set]: n }); toast('Meta guardada.'); }
  else if (t.id === 'gk') { await setSet({ gkey: t.value.trim() }); toast('Clave guardada.'); }
});
async function copyAll() { toast('Copiando a tu carpeta…'); const { n, fail } = await FO.sync(); toast(fail ? `No se pudieron copiar ${plur(fail, 'archivo', 'archivos')}. Revisa la carpeta en Ajustes.` : n ? `${plur(n, 'archivo copiado', 'archivos copiados')} a tu carpeta.` : 'Tu carpeta está al día.'); }
let fot; const folderLater = () => { if (!FO.name()) return; clearTimeout(fot); fot = setTimeout(async () => { const { n } = await FO.sync(); if (n && /^#libro-/.test(location.hash) && !sheet.open && !reader && document.activeElement?.tagName !== 'TEXTAREA') { const y = scrollY; route(); scrollTo(0, y); } }, 600); };
let st; onChange(() => { folderLater(); if (S.set.token) { clearTimeout(st); st = setTimeout(() => sync().catch(() => {}), 8000); } });

/* ---------- Arranque ---------- */
await open(); await FO.init(); CR.modo(S.set.glass); CR.iniciar();
if (DEMO && !S.books.length) await (await import('./demo.js')).seed({ save, put, uid, ymd, addD, setSet });
route();
if (S.set.token && navigator.onLine) sync().then(() => { if (!sheet.open && !reader && !/^(TEXTAREA|INPUT)$/.test(document.activeElement?.tagName)) route(); }).catch(() => {});
if ('serviceWorker' in navigator && !DEMO) navigator.serviceWorker.register('sw.js').catch(() => {});

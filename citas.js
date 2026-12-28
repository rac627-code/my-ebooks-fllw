// Citas del usuario: se pegan en Ajustes y salen al azar en Estantería y Hoy, con letra distinta y ajustadas al espacio.
import { S } from './db.js';
const FONTS = [['Playfair Cita', 1.18, 550], ['Oswald Cita', 1.22, 450], ['Caveat Cita', 1.02, 400], ['Elite Cita', 1.25, 400], ['Abril Cita', 1.14, 400], ['Cormorant Cita', 1.08, 600], ['Literata', 1.25, 500], ['Geist', 1.18, 650]];
const strip = s => s.replace(/^\s*(?:[•*·]|\d+[.)])\s+/, '').replace(/\s+/g, ' ').trim();
const unq = s => { const m = s.match(/^[«“"']([^«»“”"]+)[»”"'][.]?$/); return m ? m[1].trim() : s; };
const AUT = /^\s*[—–\-~]{1,2}\s*(\S.{1,69})$/;
function one(lines) {
  let a = ''; const l = lines.map(s => s.trim()).filter(Boolean); if (!l.length) return null;
  const m = l.length > 1 && l.at(-1).match(AUT); if (m && !/[.?!]$/.test(m[1])) { a = m[1]; l.pop(); }
  let t = strip(l.join(' '));
  if (!a) { const x = t.match(/^(.+[^\s])\s+[—–-]{1,2}\s+(\p{Lu}[^.?!—–]{1,60})$/u) || t.match(/^(.+[»”".?!…])\s*[—–-]{1,2}\s*(\p{Lu}[^.?!—–]{1,60})$/u) || t.match(/^(.+[»”".?!…])\s*\((\p{Lu}[^()]{2,60})\)$/u); if (x) [, t, a] = x; }
  t = unq(t.trim()); return t ? { t, a: a.trim() } : null;
}
// Con líneas en blanco, cada bloque es una cita; sin ellas, cada línea lo es (y «— Autor» se une a la anterior).
export function parse(s) {
  s = String(s || '').replace(/\r\n?/g, '\n').trim(); if (!s) return [];
  let g; if (/\n[ \t]*\n/.test(s)) { g = s.split(/\n(?:[ \t]*\n)+/).map(x => x.split('\n')); g = g.reduce((o, x) => { if (o.length && x.length === 1 && o.at(-1).length && AUT.test(x[0]) && !/[.?!]$/.test(x[0]) && x[0].length < 60) o.at(-1).push(x[0]); else o.push(x); return o; }, []); }
  else g = s.split('\n').reduce((o, x) => { if (o.length && AUT.test(x) && !/[.?!»”"]$/.test(x.trim()) && x.length < 60) o.at(-1).push(x); else o.push([x]); return o; }, []);
  return g.map(one).filter(Boolean);
}
let bag = [], src = null, all = [], lastF = -1, cur = null;
// Baraja completa: no repite una cita hasta haber mostrado las demás.
function pick() {
  if (src !== S.set.citas) { src = S.set.citas; all = parse(src); bag = []; cur = null; }
  if (!all.length) return null;
  if (!bag.length) { bag = all.map((_, i) => i); for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } if (all.length > 1 && all[bag.at(-1)] === cur) bag.unshift(bag.pop()); }
  return cur = all[bag.pop()];
}
export const html = '<section class="cita" id="cita" aria-label="Cita"></section>';
let ro = null;
export function show() {
  const el = document.getElementById('cita'); if (!el) return; const c = pick(); ro?.disconnect(); el.replaceChildren();
  if (!c) { el.className = 'cita vacia'; const p = document.createElement('p'), a = document.createElement('a'); p.textContent = 'Aquí aparecerán tus citas favoritas'; a.href = '#ajustes'; a.className = 'btn'; a.textContent = 'Agregar citas'; el.append(p, a); return; }
  let k; do k = Math.floor(Math.random() * FONTS.length); while (k === lastF); lastF = k; const [f, lh, w] = FONTS[k];
  el.className = 'cita'; const b = document.createElement('div'), q = document.createElement('p'); b.className = 'cq'; b.dataset.a = 'cita'; b.tabIndex = 0; b.setAttribute('role', 'button'); b.title = 'Ver otra cita';
  q.textContent = c.t; b.append(q); if (c.a) { const s = document.createElement('small'); s.textContent = c.a; b.append(s); }
  b.style.cssText = `--cf:"${f}";--cl:${lh};--cw:${w}`; el.append(b);
  const run = () => fit(el, b, q); ro = new ResizeObserver(run); ro.observe(el);
  const ready = () => { if (b.isConnected) { run(); b.classList.add('on'); } };
  Promise.race([document.fonts.load(`${w} 24px "${f}"`, c.t), new Promise(r => setTimeout(r, 1500))]).then(ready, ready);
}
function fit(el, b, q) { // la letra más grande que cabe sin cortar palabras
  const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return; let lo = 15, hi = Math.max(16, Math.min(76, H * .46));
  const cabe = s => { b.style.setProperty('--cs', s + 'px'); return b.scrollHeight <= H && q.scrollWidth <= q.clientWidth + 1; };
  if (cabe(hi)) lo = hi; else while (hi - lo > .5) { const m = (lo + hi) / 2; cabe(m) ? lo = m : hi = m; }
  b.classList.toggle('larga', !cabe(lo)); // si ni así cabe, se desliza dentro de su espacio
}
document.addEventListener('keydown', e => { if (e.target.matches?.('.cq') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); show(); } });

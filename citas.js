// Citas del usuario: se pegan en Ajustes y salen al azar en Estantería y Hoy, con letra distinta y ajustadas al espacio.
import { S, setSet } from './db.js';
// letra, interlineado, peso y escala óptica: la misma medida se ve igual de grande en todas
const FONTS = [['Playfair Cita', 1.32, 450, 1], ['Oswald Cita', 1.38, 350, .94], ['Caveat Cita', 1.12, 400, 1.24], ['Elite Cita', 1.4, 400, .88], ['Abril Cita', 1.3, 400, .95], ['Cormorant Cita', 1.2, 500, 1.18], ['Literata', 1.4, 420, .93], ['Geist', 1.38, 450, .9]];
export const TAM = { p: 17, m: 21, g: 27 };
const strip = s => s.replace(/^\s*(?:[•*·]|\d+[.)])\s+/, '').replace(/\s+/g, ' ').trim();
const unq = s => { const m = s.match(/^[«“"']([^«»“”"]+)[»”"'][.]?$/); return m ? m[1].trim() : s; };
const AUT = /^\s*[—–\-~]{1,2}\s*(\S.{1,69})$/;
export function one(lines) {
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
// La lista vive en los ajustes; la versión 8 guardaba un solo texto y se convierte la primera vez.
export const list = () => S.set.citasL || (S.set.citasL = parse(S.set.citas));
const id = c => c.t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
export async function add(l) { const old = list(), has = new Set(old.map(id)), n = []; for (const c of l) if (!has.has(id(c))) { has.add(id(c)); n.push(c); } if (n.length) await setSet({ citasL: [...n, ...old] }); return n.length; }
export const store = l => setSet({ citasL: l });
export const several = s => /\n[ \t]*\n\s*\S/.test(s.trim()) && parse(s).length > 1 || s.split('\n').filter(x => one([x])?.a).length > 1;
let bag = [], src = null, all = [], lastF = -1, cur = null;
// Baraja completa: no repite una cita hasta haber mostrado las demás.
function pick() {
  if (src !== list()) { src = all = list(); bag = []; cur = null; }
  if (!all.length) return null;
  if (!bag.length) { bag = all.map((_, i) => i); for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } if (all.length > 1 && all[bag.at(-1)] === cur) bag.unshift(bag.pop()); }
  return cur = all[bag.pop()];
}
export const html = '<section class="cita" id="cita" aria-label="Cita"></section>';
let ro = null;
export function show() {
  const el = document.getElementById('cita'); if (!el) return; const c = pick(); ro?.disconnect(); el.replaceChildren();
  if (!c) { el.className = 'cita vacia'; const p = document.createElement('p'), a = document.createElement('a'); p.textContent = 'Aquí aparecerán tus citas favoritas'; a.href = '#ajustes'; a.className = 'btn'; a.textContent = 'Agregar citas'; el.append(p, a); return; }
  let k; do k = Math.floor(Math.random() * FONTS.length); while (k === lastF); lastF = k; const [f, lh, w, e] = FONTS[k];
  el.className = 'cita'; const b = document.createElement('div'), q = document.createElement('p'); b.className = 'cq'; b.dataset.a = 'cita'; b.tabIndex = 0; b.setAttribute('role', 'button'); b.title = 'Ver otra cita';
  q.textContent = c.t; b.append(q); if (c.a) { const s = document.createElement('small'); s.textContent = c.a; b.append(s); }
  b.style.cssText = `--cf:"${f}";--cl:${lh};--cw:${w}`; b.dataset.e = e; el.append(b);
  const run = () => fit(el, b, q); ro = new ResizeObserver(run); ro.observe(el);
  const ready = () => { if (b.isConnected) { run(); b.classList.add('on'); } };
  Promise.race([document.fonts.load(`${w} 24px "${f}"`, c.t), new Promise(r => setTimeout(r, 1500))]).then(ready, ready);
}
function fit(el, b, q) { // tamaño fijo y parejo; solo baja si la cita no cabe
  const H = el.clientHeight; if (!el.clientWidth || !H) return; const e = +b.dataset.e, max = (TAM[S.set.citaT] || TAM.m) * (innerWidth > 759 ? 1.25 : 1) * e;
  const cabe = s => { b.style.setProperty('--cs', s + 'px'); return b.scrollHeight <= H && q.scrollWidth <= q.clientWidth + 1; };
  let lo = 14 * e, hi = max; if (cabe(hi)) lo = hi; else while (hi - lo > .4) { const m = (lo + hi) / 2; cabe(m) ? lo = m : hi = m; }
  b.classList.toggle('larga', !cabe(lo)); // si ni así cabe, se desliza dentro de su espacio
}
document.addEventListener('keydown', e => { if (e.target.matches?.('.cq') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); show(); } });

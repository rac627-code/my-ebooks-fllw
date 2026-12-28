// Resumen de lectura: tarjetas dibujadas en canvas al tamaño real en que se comparten.
import { S, setSet, books, sessions, book } from './db.js';
const $ = (s, r = document) => r.querySelector(s);
const p2 = n => String(n).padStart(2, '0'), iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, dt = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); }, add = (s, n) => { const d = dt(s); d.setDate(d.getDate() + n); return iso(d); };
const nf = (n, d = 0) => Number(n || 0).toLocaleString('es', { maximumFractionDigits: d }), pl = (n, a, b) => `${nf(n)} ${n === 1 ? a : b}`;
const hm = m => { m = Math.round(m); return m < 60 ? `${m} min` : `${nf(Math.floor(m / 60))} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const f = (s, o) => dt(s).toLocaleDateString('es', o), cap = s => s[0].toUpperCase() + s.slice(1);
export const FMT = { historia: ['Historia', '9:16', 1920, 250, 280], post: ['Publicación', '4:5', 1350, 84, 84], cuadro: ['Cuadrado', '1:1', 1080, 72, 72] };

/* ---------- Periodos y datos ---------- */
// Semana de lunes a domingo; mes de calendario; año del 1 de enero al 28 de diciembre.
export function periodo(k, off, hoy = iso(new Date())) {
  let a, z, t, s, mi;
  if (k === 'semana') { const d = dt(hoy); a = add(hoy, -((d.getDay() + 6) % 7) + 7 * off); z = add(a, 6); const q = a.slice(0, 7) === z.slice(0, 7); t = q ? `${+a.slice(8)} al ${f(z, { day: 'numeric', month: 'long' })}` : `${f(a, { day: 'numeric', month: 'short' })} al ${f(z, { day: 'numeric', month: 'short' })}`; s = z.slice(0, 4); mi = 'Mi semana'; t = `${t}, ${s}`; }
  else if (k === 'mes') { const d = dt(hoy.slice(0, 8) + '01'); d.setMonth(d.getMonth() + off); a = iso(d); const e = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12); z = iso(e); t = cap(f(a, { month: 'long' })) + ' de ' + a.slice(0, 4); mi = 'Mi ' + f(a, { month: 'long' }); }
  else { const y = +hoy.slice(0, 4) + off; a = `${y}-01-01`; z = `${y}-12-28`; t = `Año ${y}`; mi = `Mi ${y}`; }
  return { k, a, z, t, mi, abierto: z >= hoy, hasta: z < hoy ? z : hoy };
}
export function datos(P) {
  const en = d => d && d >= P.a && d <= P.z, ss = sessions().filter(s => en(s.date) && book(s.bookId)), fin = books().filter(b => b.status === 'terminado' && en(b.finished)).sort((a, b) => a.finished.localeCompare(b.finished));
  const reg = {}; for (const s of sessions()) reg[s.bookId] = (reg[s.bookId] || 0) + (s.pages || 0);
  const by = {}, D = {}; let pag = 0, min = 0, aud = 0;
  const w = s => Math.max((s.pages || 0) / (S.set.goalPages || 20), (s.minutes || 0) / (S.set.goalMin || 30));
  for (const s of ss) { const b = by[s.bookId] ||= { b: book(s.bookId), p: 0, m: 0, w: 0 }; b.p += s.pages || 0; b.m += s.minutes || 0; b.w += w(s); pag += s.pages || 0; min += s.minutes || 0; if (b.b.format === 'audio') aud += s.minutes || 0; const d = D[s.date] ||= { p: 0, m: 0, w: 0 }; d.p += s.pages || 0; d.m += s.minutes || 0; d.w += w(s); }
  // Igual que en Estadísticas: un libro terminado aporta las páginas que no se anotaron en sesiones.
  for (const b of fin) { const r = b.format === 'audio' ? 0 : Math.max(0, (b.pages || 0) - (reg[b.id] || 0)), x = by[b.id] ||= { b, p: 0, m: 0, w: 0 }; x.p += r; x.w += r / (S.set.goalPages || 20); pag += r; }
  const l = Object.values(by).sort((a, b) => b.w - a.w || (b.b.rating || 0) - (a.b.rating || 0)), days = Object.keys(D).sort(); let run = 0, best = 0, prev = '';
  for (const d of days) { run = prev && add(prev, 1) === d ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  const top = days.reduce((a, d) => !a || D[d].w > D[a].w ? d : a, ''), trans = Math.round((dt(P.hasta) - dt(P.a)) / 864e5) + 1, G = {};
  for (const x of l) for (const g of (x.b.subjects || []).slice(0, 5)) G[g] = (G[g] || 0) + 1;
  const wd = days.reduce((a, d) => a + ([0, 6].includes(dt(d).getDay()) ? D[d].w : 0), 0), W = days.reduce((a, d) => a + D[d].w, 0), rate = fin.filter(b => b.rating);
  return { l, fin, D, days, pag: Math.round(pag), min: Math.round(min), aud, best, top, trans, G: Object.entries(G).sort((a, b) => b[1] - a[1]).slice(0, 5), fds: W ? wd / W : 0, W, media: rate.length ? rate.reduce((a, b) => a + b.rating, 0) / rate.length : 0 };
}
function perfil(d) {
  const n = d.days.length; if (!n) return null; const t = d.D[d.top], pico = t.p >= t.m ? pl(Math.round(t.p), 'página', 'páginas') : hm(t.m);
  if (d.aud && d.aud / d.min > .5) return ['ondas', 'Todo oídos', `El ${Math.round(d.aud / d.min * 100)} % de mi tiempo fue escuchando`];
  if (n >= 3 && n / d.trans >= .75) return ['anillo', 'Constancia pura', `Abrí un libro ${n} de ${d.trans} días`];
  if (n >= 2 && d.fds >= .55) return ['sol', 'Alma de fin de semana', `El ${Math.round(d.fds * 100)} % de mi lectura fue en sábado o domingo`];
  if (d.l.length >= 4) return ['pila', 'Curiosidad múltiple', `${d.l.length} libros distintos pasaron por mis manos`];
  if (n >= 3 && t.w / d.W >= .3) return ['rayo', 'Modo maratón', `En un solo día: ${pico}`];
  return ['paso', 'A mi propio ritmo', `${pl(n, 'día', 'días')} de lectura, y sumando`];
}

/* ---------- Dibujo ---------- */
const ESP = [['#2436E0', '#FFFFFF'], ['#FFC629', '#1A1504'], ['#5B0F2E', '#FFE1EA'], ['#FFB3CC', '#2A0A16'], ['#9AD4FF', '#07203A'], ['#0F6B3A', '#EAFFF1'], ['#FF5A3C', '#1B0B06']];
const GRI = [['#F0F0F0', '#141414'], ['#5A5A5A', '#FFFFFF'], ['#BDBDBD', '#141414'], ['#2E2E2E', '#F0F0F0'], ['#8C8C8C', '#0E0E0E'], ['#D9D9D9', '#141414']];
const TEMA = {
  color: { portada: ['#FF5A3C', '#1B0B06', '#FFFFFF', '#1B0B06'], paginas: ['#FFC629', '#1A1504', '#E8391C', '#FFD769'], libro: ['#2436E0', '#FFFFFF', '#FFB3CC', '#3A4BF0'], habito: ['#FFB3CC', '#2A0A16', '#D91C49', '#FFD3E0'], fin: ['#9AD4FF', '#07203A', '#FF5A3C', '#BFE4FF'], perfil: ['#5B0F2E', '#FFE1EA', '#FFC629', '#7A1C42'], gen: ['#A9E5BB', '#0B2A18', '#0F6B3A', '#C6F0D2'], total: ['#141414', '#FFFFFF', '#FFC629', '#262626'] },
  mate: { portada: ['#161616', '#F2F2F2', '#BDBDBD', '#2B2B2B'], paginas: ['#EDEDED', '#141414', '#5A5A5A', '#DADADA'], libro: ['#1F1F1F', '#F2F2F2', '#BDBDBD', '#2E2E2E'], habito: ['#2B2B2B', '#F2F2F2', '#F2F2F2', '#3E3E3E'], fin: ['#D0D0D0', '#141414', '#5A5A5A', '#E0E0E0'], perfil: ['#101010', '#F2F2F2', '#C8C8C8', '#262626'], gen: ['#3A3A3A', '#F2F2F2', '#D9D9D9', '#4B4B4B'], total: ['#141414', '#FFFFFF', '#D9D9D9', '#262626'] }
};
const W = 1080, font = (s, w = 700, fam = 'Geist') => `${w} ${s}px ${fam},sans-serif`;
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); c.fill(); }
const ancho = (c, t, s, w) => { c.font = font(s, w); c.letterSpacing = `${-s * .03}px`; return c.measureText(t).width; };
function corta(c, t, max, s, w) { if (ancho(c, t, s, w) <= max) return t; while (t.length > 1 && ancho(c, t + '…', s, w) > max) t = t.slice(0, -1); return t.trimEnd() + '…'; }
function lineas(c, t, max, s, w) { if (t.includes('\n')) return t.split('\n').flatMap(x => lineas(c, x, max, s, w)); const o = []; let l = ''; for (const p of t.split(/\s+/)) { const n = l ? l + ' ' + p : p; if (l && ancho(c, n, s, w) > max) { o.push(l); l = p; } else l = n; } if (l) o.push(l); return o; }
// Texto en bloque: baja de tamaño hasta caber en ancho y número de líneas. «y» es el borde superior; devuelve el inferior.
function txt(c, t, x, y, max, o = {}) {
  const { s: s0 = 60, w = 700, n = 2, lh = 1.06, col, a = 'left', min = 26, dry, alto = 1e9 } = o; let s = s0, L;
  for (; ; s -= Math.max(1, s * .04)) { L = lineas(c, t, max, s, w); if (s <= min || (L.length <= n && L.length * s * lh <= alto && L.every(l => ancho(c, l, s, w) <= max))) break; }
  if (L.length > n) { L = L.slice(0, n); L[n - 1] += '…'; } L = L.map(l => corta(c, l, max, s, w));
  if (!dry) { c.font = font(s, w); c.letterSpacing = `${-s * .03}px`; c.textAlign = a; c.textBaseline = 'alphabetic'; if (col) c.fillStyle = col; L.forEach((l, i) => c.fillText(l, x, y + s * .76 + i * s * lh)); }
  return y + (L.length - 1) * s * lh + s * .96;
}
const alto = (c, t, max, o) => txt(c, t, 0, 0, max, { ...o, dry: true });
const imgs = new Map();
async function leer(u) { const r = await fetch(u, { signal: AbortSignal.timeout?.(9000) }); if (!r.ok) throw 0; const b = await r.blob(); if (!b.type.startsWith('image/') || b.size < 1200) throw 0; return b; }
async function portada(b) { // imagen utilizable en el canvas, o null para dibujar una propia
  const k = b.thumb ? 't' + b.id + b.thumb.length : b.coverUrl || b.isbn || ''; if (!k) return null; if (imgs.has(k)) return imgs.get(k); let im = null;
  const u = b.thumb ? [b.thumb] : window.LECTURA_CDN ? [] : [b.coverUrl, b.isbn && `https://covers.openlibrary.org/b/isbn/${b.isbn}-L.jpg?default=false`].filter(x => /^https:\/\/([\w-]+\.)*(openlibrary|archive)\.org\//.test(x || ''));
  for (const x of u) { try { const i = new Image(); i.src = b.thumb ? x : URL.createObjectURL(await leer(x)); await i.decode(); if (i.naturalWidth > 40) { im = i; break; } } catch { /* siguiente opción */ } }
  if (im || b.thumb || navigator.onLine) imgs.set(k, im); return im;
}
const hash = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
function dibCov(c, b, im, x, y, w, pal) {
  const h = w * 1.5; c.save(); c.shadowColor = '#0006'; c.shadowBlur = w * .09; c.shadowOffsetY = w * .035; const [bg, ink] = pal[hash(b.title) % pal.length]; c.fillStyle = bg; rr(c, x, y, w, h, w * .025); c.restore();
  c.save(); c.beginPath(); c.roundRect(x, y, w, h, w * .025); c.clip();
  if (im) { const k = Math.max(w / im.naturalWidth, h / im.naturalHeight), iw = im.naturalWidth * k, ih = im.naturalHeight * k; c.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); }
  else { c.fillStyle = ink; c.globalAlpha = .13; c.beginPath(); c.arc(x + w * .75, y + h * .68, w * .42, 0, 7); c.fill(); c.globalAlpha = 1; txt(c, b.title, x + w * .12, y + w * .13, w * .76, { s: w * .15, w: 700, n: 4, min: w * .07, col: ink }); txt(c, (b.author || '').split(',')[0], x + w * .12, y + h - w * .2, w * .76, { s: w * .075, w: 500, n: 1, min: w * .05, col: ink }); }
  const g = c.createLinearGradient(x, 0, x + w * .06, 0); g.addColorStop(0, '#fff3'); g.addColorStop(.6, '#0003'); g.addColorStop(1, '#0000'); c.fillStyle = g; c.fillRect(x, y, w * .06, h); c.restore();
}
function cinta(c, x, y, h, col) { const w = h * .66; c.fillStyle = col; c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y); c.lineTo(x + w, y + h); c.lineTo(x + w / 2, y + h * .74); c.lineTo(x, y + h); c.fill(); }

const CARD = {
  portada(c, B, P, d, T, im, pal, sp) {
    const [, ink, , mesa] = T, y = txt(c, `${P.mi}\nen libros`, B.x, B.y, B.w, { s: 176, w: 800, n: 2, lh: .95, col: ink, alto: B.h * .42 }) + 20, y2 = txt(c, pl(d.l.length, 'libro entre manos', 'libros entre manos'), B.x, y, B.w, { s: 46, w: 500, n: 1, col: ink });
    c.fillStyle = mesa; c.fillRect(0, B.z, W, B.H - B.z); // lomos: grosor según lo leído
    const l = d.l.slice(0, 6), lib = B.z - y2 - 50, mx = Math.max(...l.map(x => x.w)) || 1, g = l.map(x => 62 + 88 * Math.sqrt(x.w / mx)), k = Math.min(1.5, lib / g.reduce((a, x) => a + x, 0)); let yy = B.z;
    [...l].reverse().forEach((x, i) => { const n = l.length - 1 - i, h = g[n] * k, [bg, fg] = sp[n % sp.length], r = hash(x.b.title), w = 780 + r % 150, xx = (W - w) / 2 + ((r >> 5) % 70 - 35); yy -= h; c.fillStyle = bg; rr(c, xx, yy, w, h - 3, 8); c.fillStyle = fg; c.globalAlpha = .22; c.fillRect(xx + 34, yy, 9, h - 3); c.fillRect(xx + w - 43, yy, 9, h - 3); c.globalAlpha = 1; const s = Math.min(50, h * .42); c.font = font(s, 650); c.letterSpacing = `${-s * .02}px`; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(corta(c, x.b.title, w - 170, s, 650), xx + 76, yy + h / 2); });
  },
  paginas(c, B, P, d, T) {
    const [, ink, ac, sf] = T, H = B.H; c.save(); c.translate(W / 2, H + 60); for (let i = -7; i <= 7; i++) { c.save(); c.rotate(i * .115); c.fillStyle = i % 2 ? sf : ac; c.globalAlpha = i % 2 ? 1 : .9; const h = H * .37 - Math.abs(i) * 14; c.beginPath(); c.roundRect(-34, -h, 68, h, [34, 34, 0, 0]); c.fill(); c.restore(); } c.restore();
    const ps = d.pag > 0, big = ps ? nf(d.pag) : hm(d.min); let y = txt(c, ps ? 'Leí' : 'Escuché', B.x, B.y, B.w, { s: 76, w: 700, n: 1, col: ink }) + 4;
    y = txt(c, big, B.x - 8, y, B.w + 16, { s: 430, w: 800, n: 1, col: ink, alto: B.h * .36 }) - 6; if (ps) y = txt(c, d.pag === 1 ? 'página' : 'páginas', B.x, y, B.w, { s: 110, w: 800, n: 1, col: ink }) + 26;
    const L = []; if (ps && d.min) L.push(`y pasé ${hm(d.min)} entre libros`); const cm = d.pag * .005; if (d.prev) { const q = (ps ? d.pag / d.prev.pag : d.min / d.prev.min) - 1; if (isFinite(q) && Math.abs(q) >= .01 && q < 9.99) L.push(`${Math.abs(Math.round(q * 100))} % ${q > 0 ? 'más' : 'menos'} que ${{ semana: 'la semana', mes: 'el mes', anual: 'el año' }[P.k]} anterior`); } if (L.length < 2 && cm >= 2) L.push(`Una pila de papel de unos ${nf(cm)} cm`);
    for (const t of L) y = txt(c, t, B.x, y, B.w, { s: 46, w: 550, n: 2, col: ink }) + 12;
  },
  libro(c, B, P, d, T, im, pal) {
    const [, ink, ac, sf] = T, x = d.l[0], t = { semana: 'El libro de mi semana', mes: 'El libro de mi mes', anual: 'El libro de mi año' }[P.k]; const ot = { s: 74, w: 750, n: 1, col: ink }, y0 = alto(c, t, B.w, ot) + B.y + 60;
    const op = { s: 66, w: 800, n: 2, min: 40 }, hT = alto(c, x.b.title, B.w, op) + 120, hC = Math.min(B.z - y0 - hT - 40, 1000), w = hC / 1.5, cy = y0 + hC / 2;
    c.fillStyle = sf; c.beginPath(); c.arc(W / 2, cy, hC * .53, 0, 7); c.fill(); c.fillStyle = ac; c.beginPath(); c.arc(W / 2 + hC * .44, cy + hC * .33, hC * .15, 0, 7); c.fill(); txt(c, t, B.x, B.y, B.w, ot);
    c.save(); c.translate(W / 2, cy); c.rotate(-.06); dibCov(c, x.b, im[0], -w / 2, -hC / 2, w, pal); c.restore();
    let y = txt(c, x.b.title, B.x, y0 + hC + 44, B.w, { ...op, col: ink }) + 8; y = txt(c, [x.b.author?.split(',')[0], x.p ? pl(Math.round(x.p), 'página', 'páginas') : '', !x.p && x.m ? hm(x.m) : ''].filter(Boolean).join(' · '), B.x, y, B.w, { s: 42, w: 500, n: 1, col: ac });
  },
  habito(c, B, P, d, T) {
    const [, ink, ac, sf] = T, n = d.days.length; let y = txt(c, P.abierto || P.k === 'anual' ? `Leí ${pl(n, 'día', 'días')}` : `Leí\n${n} de ${d.trans} días`, B.x, B.y, B.w, { s: 150, w: 800, n: 2, lh: .96, col: ink, alto: B.h * .3 }) + 16;
    y = txt(c, d.best > 1 ? `Mi mejor racha: ${d.best} días seguidos` : `Mi mejor día: ${cap(f(d.top, { weekday: 'long', day: 'numeric', month: 'long' }))}`, B.x, y, B.w, { s: 46, w: 550, n: 2, col: ink }) + 56;
    const h = B.z - y, mx = Math.max(...Object.values(d.D).map(x => x.w)) || 1, let7 = 'LMXJVSD';
    if (P.k === 'mes') { const o = (dt(P.a).getDay() + 6) % 7, N = +P.z.slice(8), R = Math.ceil((o + N) / 7), g = 12, q = Math.min((B.w - 6 * g) / 7, (h - 44 - (R - 1) * g) / R), wq = (B.w - 6 * g) / 7; c.textAlign = 'center'; c.textBaseline = 'middle'; for (let i = 0; i < 7; i++) { c.fillStyle = ink; c.font = font(30, 600); c.letterSpacing = '0px'; c.fillText(let7[i], B.x + i * (wq + g) + wq / 2, y + 12); } for (let i = 1; i <= N; i++) { const k = o + i - 1, x = B.x + (k % 7) * (wq + g), yy = y + 44 + Math.floor(k / 7) * (q + g), v = d.D[P.a.slice(0, 8) + p2(i)]; c.fillStyle = sf; rr(c, x, yy, wq, q, 16); if (v) { c.fillStyle = ac; c.globalAlpha = .45 + .55 * Math.min(1, v.w); rr(c, x, yy, wq, q, 16); c.globalAlpha = 1; } c.fillStyle = v ? (T[0] === '#2B2B2B' ? '#141414' : '#fff') : ink; c.globalAlpha = v ? 1 : .55; c.font = font(32, 650); c.fillText(i, x + wq / 2, yy + q / 2 + 2); c.globalAlpha = 1; } return; }
    const an = P.k === 'anual', V = an ? Array.from({ length: 12 }, (_, i) => d.days.filter(x => +x.slice(5, 7) === i + 1).reduce((a, x) => a + d.D[x].w, 0)) : Array.from({ length: 7 }, (_, i) => d.D[add(P.a, i)]?.w || 0), M = Math.max(...V) || 1, m = V.length, g = an ? 16 : 24, w = (B.w - g * (m - 1)) / m, hh = h - 62;
    V.forEach((v, i) => { const x = B.x + i * (w + g); c.fillStyle = sf; rr(c, x, y, w, hh, w / 2); if (v) { c.fillStyle = v === M ? ink : ac; if (T[0] === '#2B2B2B') c.fillStyle = v === M ? '#fff' : '#9a9a9a'; const b = Math.max(w, hh * v / M); rr(c, x, y + hh - b, w, b, w / 2); } c.fillStyle = ink; c.font = font(34, 650); c.letterSpacing = '0px'; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillText((an ? 'EFMAMJJASOND' : let7)[i], x + w / 2, B.z - 4); });
  },
  fin(c, B, P, d, T, im, pal) {
    const [, ink] = T, n = d.fin.length; let y = txt(c, `Terminé\n${pl(n, 'libro', 'libros')}`, B.x, B.y, B.w, { s: 150, w: 800, n: 2, lh: .96, col: ink, alto: B.h * .3 }) + 16;
    if (d.media) y = txt(c, `Mi puntuación media: ${nf(d.media, 1)} de 5`, B.x, y, B.w, { s: 46, w: 550, n: 1, col: ink }); y += 44;
    const l = d.fin.slice(-9), m = l.length, h = B.z - y; let C = 1, w = 0; for (let k = 1; k <= Math.min(m, 5); k++) { const r = Math.ceil(m / k), q = Math.min((B.w - 28 * (k - 1)) / k, (h - 28 * (r - 1)) / r / 1.5); if (q > w) { w = q; C = k; } } const R = Math.ceil(m / C), H = R * w * 1.5 + 28 * (R - 1), y0 = y + (h - H) / 2;
    l.forEach((b, i) => { const r = Math.floor(i / C), e = r === R - 1 ? m - r * C : C, gx = Math.min(60, C > 1 ? (B.w - C * w) / (C - 1) : 0), ww = e * w + (e - 1) * gx; dibCov(c, b, im[i], (W - ww) / 2 + (i % C) * (w + gx), y0 + r * (w * 1.5 + 28), w, pal); });
  },
  perfil(c, B, P, d, T) {
    const [, ink, ac, sf] = T, [e, n, t] = perfil(d), o = { s: 150, w: 800, n: 2, lh: .96 }, y0 = txt(c, 'Mi forma de leer', B.x, B.y, B.w, { s: 60, w: 600, n: 1, col: ac }) + 20, hB = alto(c, n, B.w, o) + 16 + alto(c, t, B.w, { s: 48, w: 500, n: 2 }), hh = B.z - y0 - hB - 40, r = Math.min(hh / 2, B.w / 2), cx = W / 2, cy = y0 + hh / 2;
    c.fillStyle = sf; c.beginPath(); c.arc(cx, cy, r, 0, 7); c.fill(); c.fillStyle = ac; c.strokeStyle = ac; const N = d.days.length;
    if (e === 'ondas') [.28, .55, .85, .5, 1, .7, .4, .75, .3].forEach((v, i) => rr(c, cx + (i - 4) * r * .17 - r * .05, cy - r * .62 * v, r * .1, r * 1.24 * v, r)); 
    else if (e === 'anillo') { const m = Math.min(28, d.trans), on = Math.round(m * N / d.trans); for (let i = 0; i < m; i++) { const a = i / m * Math.PI * 2 - Math.PI / 2; c.globalAlpha = i < on ? 1 : .28; c.beginPath(); c.arc(cx + Math.cos(a) * r * .7, cy + Math.sin(a) * r * .7, Math.min(r * .17, r * 1.8 / m), 0, 7); c.fill(); } c.globalAlpha = 1; txt(c, String(N), cx, cy - r * .3, r, { s: r * .62, w: 800, n: 1, a: 'center', col: ink }); }
    else if (e === 'sol') { for (let i = 0; i < 14; i++) { c.save(); c.translate(cx, cy); c.rotate(i / 14 * Math.PI * 2); rr(c, r * .56, -r * .05, r * .3, r * .1, r); c.restore(); } c.beginPath(); c.arc(cx, cy, r * .43, 0, 7); c.fill(); }
    else if (e === 'pila') [1, .82, .94, .74, .88].forEach((v, i) => { c.globalAlpha = 1 - i * .14; rr(c, cx - r * .6 * v + (i % 2 ? r * .06 : 0), cy + r * .5 - (i + 1) * r * .22, r * 1.2 * v, r * .2, 10); }), c.globalAlpha = 1;
    else if (e === 'rayo') { c.beginPath(); [[.12, -.78], [-.46, .12], [-.06, .12], [-.14, .78], [.46, -.16], [.05, -.16]].forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](cx + x * r, cy + y * r)); c.fill(); }
    else for (let i = 0; i < 5; i++) { c.globalAlpha = .35 + i * .16; const h = r * (.28 + i * .2); rr(c, cx + (i - 2) * r * .27 - r * .11, cy + r * .54 - h, r * .22, h, 12); } c.globalAlpha = 1;
    const y = txt(c, n, B.x, B.z - hB, B.w, { ...o, col: ink }) + 16; txt(c, t, B.x, y, B.w, { s: 48, w: 500, n: 2, col: ink });
  },
  gen(c, B, P, d, T) {
    const [, ink, ac, sf] = T; let y = txt(c, 'Los géneros que\nme acompañaron', B.x, B.y, B.w, { s: 118, w: 800, n: 2, lh: .97, col: ink, alto: B.h * .34 }) + 50; const m = d.G[0][1], g = 20, h = Math.min(170, (B.z - y - g * (d.G.length - 1)) / d.G.length); y += (B.z - y - d.G.length * h - g * (d.G.length - 1));
    d.G.forEach(([k, v], i) => { const w = Math.max(.36, v / m) * B.w, yy = y + i * (h + g); c.fillStyle = sf; rr(c, B.x, yy, B.w, h, 22); c.fillStyle = i ? ac : ink; rr(c, B.x, yy, w, h, 22); const s = Math.min(56, h * .42), d0 = ancho(c, cap(k), s, 700) + 72 < w, on = T[0] === '#3A3A3A' ? '#141414' : '#fff'; c.font = font(s, 700); c.letterSpacing = `${-s * .03}px`; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = d0 ? on : ink; c.fillText(corta(c, cap(k), d0 ? w - 60 : B.w - w - 130, s, 700), d0 ? B.x + 34 : B.x + w + 24, yy + h / 2 + 3); c.font = font(s, 700); c.textAlign = 'right'; c.fillStyle = v === m ? on : ink; c.fillText(v, B.x + B.w - 30, yy + h / 2 + 3); });
  },
  total(c, B, P, d, T, im, pal) {
    const [, ink, ac, sf] = T; let y = txt(c, `${P.mi}\nen libros`, B.x, B.y, B.w, { s: 128, w: 800, n: 2, lh: .97, col: ink, alto: B.h * .24 }) + 34;
    const K = [[nf(d.pag), d.pag === 1 ? 'página' : 'páginas', d.pag], [hm(d.min), 'entre libros', d.min], [nf(d.days.length), d.days.length === 1 ? 'día de lectura' : 'días de lectura', d.days.length], [nf(d.fin.length), d.fin.length === 1 ? 'libro terminado' : 'libros terminados', d.fin.length], [nf(d.l.length), d.l.length === 1 ? 'libro' : 'libros', 1]].filter(k => k[2]).slice(0, 4), R = Math.ceil(K.length / 2), hk = B.H > 1200 ? 190 : 150, g = 20, hK = R * hk + (R - 1) * g, l = d.l.slice(0, 4), h = B.z - y - hK - 40, m = l.length, tam = q => Math.min((h - 28 * (q - 1)) / q / 1.5, (B.w - 26 * (Math.ceil(m / q) - 1)) / Math.ceil(m / q)), F = m > 2 && tam(2) > tam(1) ? 2 : 1, w = tam(F), C = Math.ceil(m / F), hC = w * 1.5, H = F * hC + 28 * (F - 1);
    l.forEach((x, i) => { const r = Math.floor(i / C), e = r === F - 1 ? m - r * C : C, gx = C > 1 ? Math.min(40, (B.w - C * w) / (C - 1)) : 0; dibCov(c, x.b, im[i], (W - e * w - (e - 1) * gx) / 2 + (i % C) * (w + gx), y + (h - H) / 2 + r * (hC + 28), w, pal); }); y = B.z - hK;
    K.forEach(([a, b], i) => { const solo = K.length % 2 && i === K.length - 1, wk = solo ? B.w : (B.w - g) / 2, x = B.x + (i % 2) * (wk + g), yy = y + Math.floor(i / 2) * (hk + g); c.fillStyle = i ? sf : ac; rr(c, x, yy, wk, hk, 24); const col = i ? ink : '#141414', s = hk * .43; txt(c, a, x + 30, yy + hk * .16, wk - 60, { s, w: 800, n: 1, col, min: 30 }); txt(c, b, x + 30, yy + hk * .66, wk - 60, { s: 36, w: 500, n: 1, col }); });
  }
};
export function lista(d) { const o = ['portada']; if (d.pag || d.min) o.push('paginas'); o.push('libro'); if (d.days.length) o.push('habito'); if (d.fin.length > 1 || (d.fin.length && d.fin[0].id !== d.l[0].b.id)) o.push('fin'); if (perfil(d)) o.push('perfil'); if (d.G.length > 1) o.push('gen'); return [...o, 'total']; }
export async function dibujar(k, P, d, fmt, sty) {
  const [, , H, a, z] = FMT[fmt], T = TEMA[sty][k], cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d'); c.fillStyle = T[0]; c.fillRect(0, 0, W, H);
  const x = 84, pal = sty === 'mate' ? GRI : ESP, sp = pal.filter(p => p[0] !== T[0]), bs = k === 'libro' ? [d.l[0].b] : k === 'fin' ? d.fin.slice(-9) : k === 'total' ? d.l.slice(0, 4).map(x => x.b) : [], im = await Promise.all(bs.map(portada));
  const cab = () => { txt(c, P.t, x, a, 700, { s: 34, w: 600, n: 1, col: T[1] }); c.font = font(34, 700); c.letterSpacing = '-1px'; c.textAlign = 'right'; c.textBaseline = 'alphabetic'; c.fillStyle = T[1]; c.fillText('Lectura', W - x, a + 26); const w = c.measureText('Lectura').width; cinta(c, W - x - w - 34, a - 1, 30, T[1]); };
  CARD[k](c, { x, y: a + 84, w: W - 2 * x, z: H - z, h: H - z - a - 84, H }, P, d, T, im, pal, sp); cab();
  return new Promise(r => cv.toBlob(b => { cv.width = 0; r(b); }, 'image/png'));
}
const ALT = { portada: 'Portada', paginas: 'Páginas y tiempo', libro: 'Libro destacado', habito: 'Días de lectura', fin: 'Libros terminados', perfil: 'Forma de leer', gen: 'Géneros', total: 'Resumen completo' };

/* ---------- Pantalla ---------- */
let U, V, k = '', off = 0, L = [], i = 0, my = 0;
const op = () => ({ fmt: 'historia', sty: 'color', ...(S.set.wrap || {}) });
export function vista(el, u) {
  V = el; U = u; if (!k) { k = 'semana'; const h = iso(new Date()).slice(5); if (h >= '12-28') k = 'anual'; else if (h <= '01-15') { k = 'anual'; off = -1; } }
  const o = op(), seg = (a, l, v) => `<div class="seg">${l.map(([x, t]) => `<button data-a="${a}" data-v="${x}" aria-pressed="${x === v}">${t}</button>`).join('')}</div>`;
  V.innerHTML = `<div class="top"><a class="ic" style="margin-left:-12px" href="#estadisticas" aria-label="Volver a estadísticas">${u.ico('back')}</a><h1 style="flex:1">Mi resumen</h1></div>${seg('wrk', [['semana', 'Semana'], ['mes', 'Mes'], ['anual', 'Año']], k)}
  <div class="wrp"><button class="ic" data-a="wro" data-v="-1" aria-label="Periodo anterior">${u.ico('back')}</button><div id="wrt" role="status"></div><button class="ic flip" data-a="wro" data-v="1" aria-label="Periodo siguiente" id="wrn">${u.ico('back')}</button></div>
  <div id="wrs" tabindex="0" role="region" aria-label="Tarjetas del resumen"></div><p class="mute small" id="wri"></p>
  <div id="wrb"><div class="btns"><button class="btn pri" data-a="wrshare">Compartir esta</button><button class="btn" data-a="wrall">Compartir todas</button></div><div class="btns"><button class="btn" data-a="wrplay">Reproducir</button><button class="btn" data-a="wrsave">Guardar imagen</button></div></div>
  <label>Tamaño</label>${seg('wrf', Object.entries(FMT).map(([x, [t, r]]) => [x, `${t}<small>${r}</small>`]), o.fmt)}<p class="mute small" id="wrd" style="margin-top:8px"></p><label>Estilo</label>${seg('wrc', [['color', 'Color'], ['mate', 'Negro mate']], o.sty)}`;
  $('#wrs').onscroll = e => { const w = e.target.firstElementChild?.offsetWidth + 14; const n = Math.max(0, Math.min(L.length - 1, Math.round(e.target.scrollLeft / w))); if (n !== i) { i = n; pie(); } };
  hacer();
}
const pie = () => { const p = $('#wri'); if (p && L.length) p.textContent = `${i + 1} de ${L.length} · ${ALT[L[i].k]}`; };
async function hacer() {
  const n = ++my, o = op(), P = periodo(k, off), d = datos(P), box = $('#wrs'), B = $('#wrb'); L.forEach(x => URL.revokeObjectURL(x.url)); L = []; i = 0;
  $('#wrt').innerHTML = `<b>${U.esc(P.t)}</b><span class="mute small">${k === 'anual' ? '1 de enero al 28 de diciembre' : k === 'semana' ? 'Lunes a domingo' : 'Mes completo'}${P.abierto ? ', en curso' : ''}</span>`; $('#wrn').disabled = off >= 0; $('#wri').textContent = '';
  $('#wrd').textContent = `${W} × ${FMT[o.fmt][2]} px. ${{ historia: 'Para historias de Instagram y Facebook, y estados de WhatsApp.', post: 'Para publicaciones de Instagram, Facebook y Threads.', cuadro: 'Cuadrado: sirve en casi cualquier red.' }[o.fmt]}`;
  if (!d.l.length) { B.hidden = true; box.className = ''; box.innerHTML = '<p class="load">No hay lecturas en este periodo. Prueba con otro, o registra tus sesiones.</p>'; return; }
  B.hidden = false; B.querySelectorAll('button').forEach(b => { b.disabled = true; }); box.className = 'on ' + o.fmt; box.innerHTML = '<div class="wh"><p class="load">Preparando tus tarjetas…</p></div>';
  if (!P.abierto) { const q = datos(periodo(k, off - 1)); if (q.pag || q.min) d.prev = q; }
  await Promise.all([500, 600, 700, 800].map(w => document.fonts.load(font(60, w), 'Añ0'))).catch(() => {});
  const R = []; for (const c of lista(d)) { const b = await dibujar(c, P, d, o.fmt, o.sty); if (n !== my || !$('#wrs')) { R.forEach(x => URL.revokeObjectURL(x.url)); return; } R.push({ k: c, b, url: URL.createObjectURL(b), file: new File([b], `lectura-${k}-${P.a}-${R.length + 1}-${c}.png`, { type: 'image/png' }) }); }
  L = R; box.innerHTML = L.map((x, j) => `<button data-a="wrplay" data-i="${j}" aria-label="${ALT[x.k]}, ver en pantalla completa"><img src="${x.url}" alt="${ALT[x.k]}" width="${W}" height="${FMT[o.fmt][2]}"></button>`).join(''); box.scrollLeft = 0; B.querySelectorAll('button').forEach(b => { b.disabled = false; }); pie();
}
async function compartir(l) {
  const files = l.map(x => x.file); let puede = false; try { puede = !!navigator.canShare?.({ files }); } catch {}
  if (puede) { try { await navigator.share({ files }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  await guardar(l); if (!window.LECTURA_CDN) U.toast(l.length > 1 ? 'Este navegador no comparte imágenes; se descargaron en un zip.' : 'Este navegador no comparte imágenes; se descargó para que la subas tú.');
}
async function guardar(l) { if (l.length === 1) return U.download(l[0].b, l[0].file.name); const z = new JSZip(); l.forEach(x => z.file(x.file.name, x.b)); return U.download(await z.generateAsync({ type: 'blob' }), `lectura-${k}-resumen.zip`); }
function ver(j) { // reproductor a pantalla completa: avanza solo, se pausa al mantener pulsado
  const D = $('#wrapv'); let t0 = 0; const pinta = () => { D.innerHTML = `<div class="wb">${L.map((_, x) => `<i class="${x < j ? 'ya' : x === j ? 'va' : ''}"><b></b></i>`).join('')}</div><img src="${L[j].url}" alt="${ALT[L[j].k]}"><button class="ic wx" aria-label="Cerrar">${U.ico('x')}</button><button class="btn pri ws">Compartir</button>`; $('.va b', D)?.addEventListener('animationend', () => ir(1)); }, ir = n => { j += n; if (j < 0) j = 0; if (j >= L.length) { D.close(); return; } pinta(); };
  D.onpointerdown = () => { t0 = Date.now(); D.classList.add('pa'); }; D.onpointerup = D.onpointercancel = () => D.classList.remove('pa');
  D.onclick = e => { if (e.target.closest('.wx')) return D.close(); if (e.target.closest('.ws')) { D.classList.add('pa'); compartir([L[j]]).finally(() => D.classList.remove('pa')); return; } if (Date.now() - t0 < 350) ir(e.clientX < innerWidth * .33 ? -1 : 1); };
  D.onkeydown = e => { if (e.key === 'ArrowRight') ir(1); else if (e.key === 'ArrowLeft') ir(-1); }; D.onclose = () => { D.innerHTML = ''; const b = $('#wrs')?.children[Math.min(j, L.length - 1)]; b?.scrollIntoView({ block: 'nearest', inline: 'center' }); };
  D.showModal(); pinta();
}
export const actions = {
  wrk: t => { k = t.v; off = 0; vista(V, U); }, wro: t => { off = Math.min(0, off + +t.v); hacer(); },
  wrf: t => { setSet({ wrap: { ...op(), fmt: t.v } }); vista(V, U); }, wrc: t => { setSet({ wrap: { ...op(), sty: t.v } }); vista(V, U); },
  wrshare: () => L[i] && compartir([L[i]]), wrall: () => L.length && compartir(L), wrsave: () => L[i] && guardar([L[i]]), wrplay: t => L.length && ver(t.i ? +t.i : 0)
};

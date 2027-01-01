// Calendario de lectura: cada día muestra las portadas de los libros registrados.
import { books, sessions, book } from './db.js';
const p2 = n => String(n).padStart(2, '0'), cap = s => s[0].toUpperCase() + s.slice(1);
let off = 0, U, V;
const mes = () => { const h = new Date(); return new Date(h.getFullYear(), h.getMonth() + off, 1, 12); };
function dias(pre) { // por día: libros con sesión, y los que se terminaron ese día aunque no tengan sesiones
  const D = {}, en = (d, b) => { const x = D[d] ||= new Map(); if (!x.has(b.id)) x.set(b.id, { b, p: 0, m: 0, fin: false, ss: [] }); return x.get(b.id); };
  for (const s of sessions()) { const b = s.date.startsWith(pre) && book(s.bookId); if (!b) continue; const x = en(s.date, b); x.p += s.pages || 0; x.m += s.minutes || 0; x.ss.push(s); }
  for (const b of books()) if (b.status === 'terminado' && b.finished?.startsWith(pre)) en(b.finished, b).fin = true;
  return Object.fromEntries(Object.entries(D).map(([d, m]) => [d, [...m.values()].sort((a, b) => b.p + b.m - a.p - a.m)]));
}
export function vCal(el, u) {
  V = el; U = u; const M = mes(), y = M.getFullYear(), pre = `${y}-${p2(M.getMonth() + 1)}`, N = new Date(y, M.getMonth() + 1, 0).getDate(), o = (M.getDay() + 6) % 7, D = dias(pre), hoy = u.ymd(), L = Object.keys(D).filter(d => D[d].some(x => x.ss.length)), T = {};
  for (const d in D) for (const x of D[d]) { const t = T[x.b.id] ||= { b: x.b, n: 0, p: 0, m: 0 }; t.n += x.ss.length ? 1 : 0; t.p += x.p; t.m += x.m; }
  const l = Object.values(T).sort((a, b) => b.n - a.n || b.p + b.m - a.p - a.m), sum = k => l.reduce((a, x) => a + x[k], 0);
  let c = '<span></span>'.repeat(o);
  for (let i = 1; i <= N; i++) { const d = `${pre}-${p2(i)}`, x = D[d] || [], h = d === hoy ? ' hoy' : '', t = cap(new Date(y, M.getMonth(), i).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' }));
    c += x.length ? `<button class="cd${h}" data-a="cald" data-d="${d}" data-n="${Math.min(3, x.length)}" aria-label="${u.esc(`${t}: ${x.map(q => q.b.title).join(', ')}`)}">${x.slice(0, 3).map(q => u.cover(q.b)).join('')}<b>${i}</b>${x.length > 3 ? `<i>+${x.length - 3}</i>` : ''}</button>` : d > hoy ? `<div class="cd fut">${i}</div>` : `<button class="cd vac${h}" data-a="cald" data-d="${d}" aria-label="${t}: sin lectura">${i}</button>`; }
  V.innerHTML = `<div class="top"><h1 class="mes">${cap(M.toLocaleDateString('es', { month: 'long' }))} <span class="mute" style="font-weight:500">${y}</span></h1><div class="tools">${off ? '<button class="ic" style="width:auto;padding:0 14px;font-weight:650;border-radius:99px" data-a="calm" data-v="0">Hoy</button>' : ''}<button class="ic" data-a="calm" data-v="-1" aria-label="Mes anterior">${u.ico('back')}</button><button class="ic flip" data-a="calm" data-v="1" aria-label="Mes siguiente" ${off < 0 ? '' : 'disabled style="opacity:.3"'}>${u.ico('back')}</button></div></div>
  <section class="gc cal"><div class="cdw" aria-hidden="true">${[...'LMXJVSD'].map(x => `<span>${x}</span>`).join('')}</div><div class="cdg">${c}</div></section>
  <section class="gc c3"><div><b>${L.length}</b><span>${L.length === 1 ? 'día leído' : 'días leídos'}</span></div><div><b>${u.nf(sum('p'))}</b><span>páginas</span></div><div><b>${u.hm(sum('m'))}</b><span>de lectura</span></div></section>
  ${l.length ? `<h2 style="margin-top:22px">Libros del mes</h2><div class="cbk">${l.map(x => `<a href="#libro-${x.b.id}" aria-label="${u.esc(x.b.title)}">${u.cover(x.b)}${x.n ? `${x.n} ${x.n === 1 ? 'día' : 'días'}` : 'Terminado'}</a>`).join('')}</div>` : '<p class="mute" style="text-align:center;margin-top:20px">Todavía no hay lecturas este mes. Toca un día para agregar una sesión.</p>'}`;
}
export const actions = {
  calm: t => { off = +t.v ? Math.min(0, off + +t.v) : 0; vCal(V, U); },
  cald: t => { const d = t.d, x = dias(d)[d] || [], f = cap(new Date(d + 'T12:00:00').toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' }));
    U.openSheet(f, `<div class="in">${x.map(q => (q.ss.length ? q.ss : [null]).map(s => `<div class="cdr"><a href="#libro-${q.b.id}">${U.cover(q.b)}</a><div><h3>${U.esc(q.b.title)}</h3><p>${s ? [U.tramo(s), s.pages ? `${U.nf(s.pages)} pág.` : '', s.minutes ? U.hm(s.minutes) : ''].filter(Boolean).join(' · ') : ''}${q.fin ? `${s ? '<br>' : ''}Terminado este día` : ''}${s?.note ? `<br>${U.esc(s.note)}` : ''}</p></div>${s ? `<button class="link" data-a="sesed" data-id="${q.b.id}" data-s="${s.id}">Editar</button>` : ''}</div>`).join('')).join('') || '<p class="mute">No registraste lectura este día.</p>'}<div class="foot"><button class="btn pri" data-a="calses" data-d="${d}">Agregar sesión</button></div></div>`); },
  calses: t => U.logSheet('', '', t.d)
};

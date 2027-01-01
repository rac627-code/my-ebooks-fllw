// Efectos: refracción de la cápsula, luz ambiente con la portada y aparición de datos al desplazarse.
const $ = s => document.querySelector(s), quieto = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
// Mapa de desplazamiento con la forma de la cápsula: el borde curva lo que hay detrás, como una lente.
function lente() {
  const n = $('#nav'), w = Math.round(n.offsetWidth), h = Math.round(n.offsetHeight); if (!w || !h || n.dataset.l === w + 'x' + h) return; n.dataset.l = w + 'x' + h;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), im = x.createImageData(w, h), r = h / 2, B = Math.min(20, r);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const px = i + .5, py = j + .5, cx = Math.max(r, Math.min(w - r, px)), dx = px - cx, dy = py - r, l = Math.hypot(dx, dy) || 1, d = r - l, t = d < 0 ? 0 : Math.max(0, 1 - d / B), k = t * t * t, o = (j * w + i) * 4; im.data[o] = 128 + dx / l * k * 127; im.data[o + 1] = 128 + dy / l * k * 127; im.data[o + 2] = 128; im.data[o + 3] = 255; }
  x.putImageData(im, 0, 0); $('#lsvg')?.remove();
  document.body.insertAdjacentHTML('beforeend', `<svg id="lsvg" style="position:fixed;width:0;height:0" aria-hidden="true"><filter id="lente" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="${c.toDataURL()}" x="0" y="0" width="${w}" height="${h}" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="-46" xChannelSelector="R" yChannelSelector="G"/></filter></svg>`);
}
export function iniciar() { // solo Chromium aplica filtros SVG al fondo; los demás usan desenfoque
  if (!/Chrom(e|ium)\//.test(navigator.userAgent)) return; const f = () => { try { lente(); $('#nav').classList.add('lente'); } catch { /* queda el desenfoque */ } }; f(); let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(f, 200); });
}
export const modo = v => document.documentElement.classList.toggle('ligero', v === 'ligero');
let amb = '';
export function ambiente(src) { if ((src || '') === amb) return; amb = src || ''; const A = $('#amb'), old = A.querySelector('img'); if (old) { old.classList.remove('on'); setTimeout(() => old.remove(), 900); } if (!src) return; const i = new Image(); i.alt = ''; i.onload = () => { if (amb === src) { A.append(i); requestAnimationFrame(() => requestAnimationFrame(() => i.classList.add('on'))); } }; i.src = src; }
const es = (n, d) => n.toLocaleString('es', { minimumFractionDigits: d, maximumFractionDigits: d });
function contar(el) { const fin = el.textContent; if (!/\d/.test(fin) || quieto()) return; const t0 = performance.now(), D = 1000, f = t => { const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3); if (!el.isConnected) return; if (k >= 1) { el.textContent = fin; return; } el.textContent = fin.replace(/\d[\d.]*(?:,(\d+))?/g, (m, c) => es(parseFloat(m.replace(/\./g, '').replace(',', '.')) * e, c ? c.length : 0)); requestAnimationFrame(f); }; el.setAttribute('aria-label', fin); el.textContent = fin.replace(/\d/g, '0'); requestAnimationFrame(f); }
let ob = null;
export function revelar(root) {
  ob?.disconnect(); if (quieto() || !('IntersectionObserver' in window)) return;
  const l = [...root.querySelectorAll('.kpi>div,.gc,.duo>div,.wrapb,.rvt')]; l.forEach(e => e.classList.add('rv')); root.querySelectorAll('.kpi>div').forEach((e, i) => e.style.setProperty('--d', (i % 2) * 90));
  root.querySelectorAll('.cols').forEach(c => [...c.children].forEach((e, i) => e.style.setProperty('--i', i))); root.querySelectorAll('.heat i').forEach((e, i) => e.style.setProperty('--i', Math.floor(i / 7))); root.querySelectorAll('.duo>div').forEach(d => d.querySelectorAll('.hb').forEach((e, i) => e.style.setProperty('--i', i)));
  ob = new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) return; ob.unobserve(e.target); e.target.classList.add('in'); const b = e.target.matches('.kpi>div') && e.target.querySelector('.big'); if (b) contar(b); }), { threshold: .22, rootMargin: '0px 0px -84px 0px' }); l.forEach(e => ob.observe(e));
}

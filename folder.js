// Carpeta del usuario: copia cada ePub o PDF como Autor/Título.ext para que otras apps puedan usarlo.
import { S, get, put, del, books, setSet } from './db.js';
let dir = null, busy = null;
export const supported = () => 'showDirectoryPicker' in window && !window.LECTURA_CDN;
export const name = () => dir?.name || '';
const map = () => S.set.folder || {};
const clean = (s, n = 90) => String(s || '').normalize('NFC').replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n).replace(/[. ]+$/, '');
export const init = async () => { try { dir = supported() ? await get('kv', 'dir') || null : null; } catch { dir = null; } };
export const granted = async () => { try { return !!dir && await dir.queryPermission({ mode: 'readwrite' }) === 'granted'; } catch { return false; } };
// Chrome exige un toque del usuario para volver a dar permiso: llamar siempre desde un botón.
export async function request() { if (!dir) return false; try { return await granted() || await dir.requestPermission({ mode: 'readwrite' }) === 'granted'; } catch { return false; } }
export async function choose() {
  const d = await window.showDirectoryPicker({ id: 'lectura-libros', mode: 'readwrite' });
  const same = dir && await dir.isSameEntry(d).catch(() => false); dir = d; await put('kv', 'dir', d); if (!same) await setSet({ folder: {} });
  return request();
}
export async function forget() { dir = null; await del('kv', 'dir'); await setSet({ folder: {} }); }
// Registro por libro: p = ruta real, k = ruta ideal con la que se creó, ok = copia al día, own = archivo colocado por el usuario (no se mueve).
const key = b => `${clean((b.author || '').split(',')[0], 60) || 'Sin autor'}/${clean(b.title) || 'Sin título'}.${b.fileType}`;
export const pathOf = b => map()[b.id]?.p || '';
export const pending = () => dir ? books().filter(b => { const m = map()[b.id]; return b.hasFile && (!m?.ok || (!m.own && m.k !== key(b))); }) : [];
export const touch = id => map()[id] ? setSet({ folder: { ...map(), [id]: { ...map()[id], ok: false } } }) : null;
async function parent(p, create) { const a = p.split('/'), f = a.pop(); let d = dir; for (const x of a) d = await d.getDirectoryHandle(x, { create }); return [d, f]; }
async function erase(p) { try { const [d, f] = await parent(p); await d.removeEntry(f); if (p.split('/').length === 2) await dir.removeEntry(p.split('/')[0]); } catch { /* ya no estaba, o el autor tiene más libros */ } }
export async function drop(id) { const m = map()[id]; if (!m) return; if (await granted()) await erase(m.p); const n = { ...map() }; delete n[id]; await setSet({ folder: n }); }
export function sync() { return busy ||= run().finally(() => { busy = null; }); }
async function run() {
  if (!await granted()) return { n: 0, fail: 0 };
  let n = 0, fail = 0;
  for (const b of pending()) {
    try {
      const blob = await get('files', b.id); if (!blob) continue;
      const k = key(b), old = map()[b.id]; let p = old && (old.own || old.k === k) ? old.p : '';
      if (!p) { // ruta nueva: no pisa otro libro ni un archivo ajeno; si ya hay uno idéntico en tamaño, lo adopta
        const used = new Set(Object.entries(map()).filter(([i]) => i !== b.id).map(([, v]) => v.p.toLowerCase()));
        for (let i = 1; !p; i++) { const q = i === 1 ? k : k.replace(/(\.\w+)$/, ` (${i})$1`); if (used.has(q.toLowerCase())) continue; const x = await parent(q).then(([d, f]) => d.getFileHandle(f)).then(h => h.getFile()).catch(() => null); if (!x || x.size === blob.size) p = q; }
      }
      const [d, f] = await parent(p, true), h = await d.getFileHandle(f, { create: true }), w = await h.createWritable(); await w.write(blob); await w.close();
      if ((await h.getFile()).size !== blob.size) throw new Error('incompleto');
      if (old && old.p !== p) await erase(old.p);
      await setSet({ folder: { ...map(), [b.id]: { p, k, ok: true, ...(old?.own && { own: true }) } } }); n++;
    } catch { fail++; if (!await exists()) break; }
  }
  return { n, fail };
}
async function exists() { try { for await (const _ of dir.keys()) break; return true; } catch { return false; } }
// Archivos que el usuario puso a mano en la carpeta (hasta 3 niveles).
export async function scan() {
  const known = new Set(Object.values(map()).map(v => v.p)), out = [];
  const walk = async (d, pre, k) => { for await (const [n, h] of d.entries()) { if (n.startsWith('.')) continue; if (h.kind === 'directory') { if (k < 3) await walk(h, pre + n + '/', k + 1); } else if (/\.(epub|pdf)$/i.test(n) && !known.has(pre + n)) out.push({ p: pre + n, h }); } };
  await walk(dir, '', 0); return out;
}
export const link = (id, p) => setSet({ folder: { ...map(), [id]: { p, ok: true, own: true } } });

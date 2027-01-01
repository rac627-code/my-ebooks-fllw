// Almacenamiento local: IndexedDB, con respaldo en memoria si el navegador lo bloquea.
let db = null; const mem = { books: new Map(), sessions: new Map(), files: new Map(), kv: new Map() };
export const S = { books: [], sessions: [], set: {} };
const DEF = { goalPages: 20, goalMin: 30, goalYear: 12, readerSize: 19, readerTheme: 'oscuro', readerFont: 'Literata', readerLine: 1.6 };

const wrap = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const store = (n, m = 'readonly') => db.transaction(n, m).objectStore(n);
export async function get(n, k) { return db ? wrap(store(n).get(k)) : mem[n].get(k); }
export async function put(n, k, v) {
  if (!db) { mem[n].set(k, v); return; }
  await wrap(store(n, 'readwrite').put(v, k));
}
export async function del(n, k) { if (db) await wrap(store(n, 'readwrite').delete(k)); else mem[n].delete(k); }
async function all(n) { return db ? wrap(store(n).getAll()) : [...mem[n].values()]; }

export async function open() {
  try {
    db = await new Promise((ok, no) => {
      const r = indexedDB.open('lectura', 1);
      r.onupgradeneeded = () => ['books', 'sessions', 'files', 'kv'].forEach(s => r.result.createObjectStore(s));
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
      setTimeout(() => no(new Error('timeout')), 5000);
    });
  } catch (e) { db = null; }
  await reload();
}
export const isPersistent = () => !!db;
export async function reload() {
  S.books = await all('books'); S.sessions = await all('sessions');
  S.set = { ...DEF, ...(await get('kv', 'settings') || {}) };
}
let hook = () => {};
export const onChange = f => { hook = f; };
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export async function save(kind, o, silent) {
  if (!silent) o.updatedAt = Date.now();
  const list = S[kind], i = list.findIndex(x => x.id === o.id);
  if (i < 0) list.push(o); else list[i] = o;
  await put(kind, o.id, o);
  if (!silent) hook();
}
// Se conserva una marca de borrado para que la sincronización no reviva lo eliminado.
export async function remove(kind, id) {
  await save(kind, { id, deleted: true });
  if (kind === 'books') {
    await del('files', id);
    for (const s of S.sessions.filter(s => s.bookId === id && !s.deleted)) await save('sessions', { id: s.id, deleted: true });
  }
}
const LOCAL = ['token', 'gistId', 'lastSync', 'gkey', 'timer', 'lastBackup', 'shelf', 'folder', 'wrap', 'glass'];
export async function setSet(p) {
  Object.assign(S.set, p);
  if (Object.keys(p).some(k => !LOCAL.includes(k))) { S.set.updatedAt = Date.now(); hook(); }
  await put('kv', 'settings', S.set);
}
export const books = () => S.books.filter(b => !b.deleted);
export const sessions = () => S.sessions.filter(s => !s.deleted);
export const book = id => S.books.find(b => b.id === id && !b.deleted);

export function dump() {
  const set = { ...S.set }; LOCAL.forEach(k => delete set[k]);
  // hasFile depende del dispositivo: los archivos no viajan en la copia
  return { app: 'lectura', v: 1, books: S.books.map(({ hasFile, ...b }) => b), sessions: S.sessions, set };
}
export async function merge(d) {
  if (!d || d.app !== 'lectura' || !Array.isArray(d.books) || !Array.isArray(d.sessions)) throw new Error('El archivo no es una copia de Lectura.');
  let n = 0;
  for (const kind of ['books', 'sessions']) for (const o of d[kind]) {
    if (!o || typeof o.id !== 'string') continue;
    const mine = S[kind].find(x => x.id === o.id);
    if (mine && (mine.updatedAt || 0) >= (o.updatedAt || 0)) continue;
    const { hasFile, ...rest } = o;
    if (kind === 'books' && mine?.hasFile) { if (o.deleted) await del('files', o.id); else rest.hasFile = true; }
    await save(kind, rest, true); n++;
  }
  if (d.set && (d.set.updatedAt || 0) > (S.set.updatedAt || 0)) {
    LOCAL.forEach(k => delete d.set[k]);
    Object.assign(S.set, d.set); await put('kv', 'settings', S.set);
  }
  return n;
}

// IndexedDB（ブラウザ内のデータベース）への保存。失敗したら例外を投げ、呼び出し側でエラー表示する。
// 試作（モック）用：本番の記録と混ざらないよう、別の保存場所を使う
const DB_NAME = 'tsuzuki-mock-r2'; // 2026-12-24 試作をはじめの状態に戻すため名前を変更
const DB_VERSION = 4; // 2：お気に入り・追いかけ中の作家／3：話ごとの既読・記録の履歴／4：同期の送り待ち（sync_outbox）
export const STORES = {
  user_works: 'work_id',
  user_volumes: 'volume_id',
  user_seasons: 'season_id',
  wishlist_notes: 'note_id',
  settings: 'key',
  user_oneshots: 'oneshot_id',
  user_candidates: 'candidate_id',
  user_favorites: 'id',     // 「work:作品ID」「oneshot:読切ID」
  user_authors: 'name',     // 追いかけ中の作家
  user_chapters: 'chapter_id', // 話ごとの既読（2026-12-24）
  user_log: 'id',           // 記録の履歴：いつ・何を・どうしたか（まとめ・年間の振り返り用）
};
// ログイン中にクラウドへ送る記録の種類（上の全部）。sync_outbox は「変えたこと・消したこと」を送るまで覚えておく場所で、送らない
export const SYNC_STORES = Object.keys(STORES);
const OUTBOX = 'sync_outbox';
const ALL_STORES = { ...STORES, [OUTBOX]: 'id' };

// 書き込みのたびに呼ぶ関数（同期の予約に使う）。sync.js が登録する
let afterWrite = null;
export const onWrite = (fn) => { afterWrite = fn; };

let dbPromise = null;
// 保存場所（IndexedDB）が使えない環境では、画面を開いている間だけ記録を覚える予備の動きにする
let memory = null;
export const isMemoryMode = () => !!memory;
function useMemory() {
  if (!memory) memory = Object.fromEntries(Object.entries(ALL_STORES).map(([n, k]) => [n, { key: k, map: new Map() }]));
  return memory;
}

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('このブラウザでは記録を保存できません（IndexedDB非対応）')); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, keyPath] of Object.entries(ALL_STORES)) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('データベースを開けませんでした'));
    req.onblocked = () => reject(new Error('別のタブでツヅキが開いているため、データベースを開けません。ほかのタブを閉じてください'));
  });
  return dbPromise;
}

export async function getAll(store) {
  let db;
  try { db = await openDB(); } catch { return [...useMemory()[store].map.values()]; }
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const getOutbox = () => getAll(OUTBOX);
async function getOne(store, key) {
  let db;
  try { db = await openDB(); } catch { return useMemory()[store].map.get(key); }
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
const later = (t, prev) => (prev && prev >= t ? new Date(Date.parse(prev) + 1).toISOString() : t);

// ops: [{ store, put: obj } | { store, del: key } | { store, clear: true }]
// 送り待ち（sync_outbox）の1件は { id, store, key, _u }。put: true なら「変えた」、なければ「消した」
// ifOlder: 日時 … 同期用。いま端末にある記録がその日時より新しければ、何もしない（同期の途中で付けた記録を消さないため）
// すべて1つのトランザクションで書く。途中で失敗したら全部取り消される。
// 記録には更新日時 _u を付ける（同期で「新しい方」を決めるため）。
// local: true … この端末だけの書き込み（同期で受け取った記録・ログアウト時の消去）。日時を付け直さず、送り待ちにも入れない
export async function write(ops, { local = false } = {}) {
  const t = new Date().toISOString();
  const all = [];
  for (const o of ops) {
    // 日時は、もとの記録より必ず新しくする（時計の進んだ端末で付けた記録を直したとき、古い扱いにならないように）
    if (o.put && !local) o.put._u = later(t, o.put._u);
    if (o.store === OUTBOX || local) { all.push(o); continue; }
    if (o.del !== undefined) {
      const prev = await getOne(o.store, o.del);
      all.push(o, { store: OUTBOX, put: { id: `${o.store}/${o.del}`, store: o.store, key: o.del, _u: later(t, prev?._u) } });
    } else if (o.clear) {
      // 全部消すときも、消した記録を1件ずつ送り待ちに入れる
      const keyPath = STORES[o.store];
      const rows = await getAll(o.store);
      all.push(o, ...rows.map(r => ({ store: OUTBOX, put: { id: `${o.store}/${r[keyPath]}`, store: o.store, key: r[keyPath], _u: later(t, r._u) } })));
    } else {
      // 消したあとに同じ記録を作り直したら、「消した」の送り待ちは「変えた」に置きかわる
      const key = o.put[STORES[o.store]];
      all.push(o, { store: OUTBOX, put: { id: `${o.store}/${key}`, store: o.store, key, _u: o.put._u, put: true } });
    }
  }
  await rawWrite(all);
  if (!local && afterWrite) afterWrite();
}

async function rawWrite(ops) {
  let db;
  try { db = await openDB(); } catch {
    const m = useMemory();
    for (const o of ops) {
      const s = m[o.store];
      if (o.ifOlder !== undefined && (s.map.get(o.del ?? o.put[s.key])?._u || '') > o.ifOlder) continue;
      if (o.clear) s.map.clear(); else if (o.del !== undefined) s.map.delete(o.del); else s.map.set(o.put[s.key], structuredClone(o.put));
    }
    return;
  }
  const names = [...new Set(ops.map(o => o.store))];
  if (!names.length) return;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, 'readwrite');
    for (const o of ops) {
      const s = tx.objectStore(o.store);
      const run = () => { if (o.del !== undefined) s.delete(o.del); else s.put(o.put); };
      if (o.clear) s.clear();
      else if (o.ifOlder !== undefined) { const req = s.get(o.del ?? o.put[s.keyPath]); req.onsuccess = () => { if ((req.result?._u || '') <= o.ifOlder) run(); }; }
      else run();
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('保存に失敗しました'));
    tx.onabort = () => reject(tx.error || new Error('保存が中断されました'));
  });
}

// この端末の記録をすべて消す（ログアウト時）。クラウドの記録は消さない
export async function clearLocal() {
  await write([...Object.keys(ALL_STORES).map(store => ({ store, clear: true }))], { local: true });
}

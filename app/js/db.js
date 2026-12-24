// IndexedDB（ブラウザ内のデータベース）への保存。失敗したら例外を投げ、呼び出し側でエラー表示する。
// 試作（モック）用：本番の記録と混ざらないよう、別の保存場所を使う
const DB_NAME = 'tsuzuki-mock-r2'; // 2026-12-24 試作をはじめの状態に戻すため名前を変更
const DB_VERSION = 3; // 2：お気に入り・追いかけ中の作家を追加／3：話ごとの既読・記録の履歴を追加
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

let dbPromise = null;
// 保存場所（IndexedDB）が使えない環境では、画面を開いている間だけ記録を覚える予備の動きにする
let memory = null;
export const isMemoryMode = () => !!memory;
function useMemory() {
  if (!memory) memory = Object.fromEntries(Object.entries(STORES).map(([n, k]) => [n, { key: k, map: new Map() }]));
  return memory;
}

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('このブラウザでは記録を保存できません（IndexedDB非対応）')); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, keyPath] of Object.entries(STORES)) {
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

// ops: [{ store, put: obj } | { store, del: key } | { store, clear: true }]
// すべて1つのトランザクションで書く。途中で失敗したら全部取り消される。
export async function write(ops) {
  let db;
  try { db = await openDB(); } catch {
    const m = useMemory();
    for (const o of ops) {
      const s = m[o.store];
      if (o.clear) s.map.clear(); else if (o.del !== undefined) s.map.delete(o.del); else s.map.set(o.put[s.key], structuredClone(o.put));
    }
    return;
  }
  const names = [...new Set(ops.map(o => o.store))];
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, 'readwrite');
    for (const o of ops) {
      const s = tx.objectStore(o.store);
      if (o.clear) s.clear();
      else if (o.del !== undefined) s.delete(o.del);
      else s.put(o.put);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('保存に失敗しました'));
    tx.onabort = () => reject(tx.error || new Error('保存が中断されました'));
  });
}

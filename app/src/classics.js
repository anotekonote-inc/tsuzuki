// 昔の雑誌連載・単行本の作品。数が多いので、アプリを開いたときには読まず、検索を始めたときと、その中の作品を記録しているときだけ読む。
// ・data/classic.json（3巻以上の作品。作品IDは m-…）を先に読み、
// ・data/classic-more.json（1〜2巻の作品と、立川まんがぱーくの蔵書にだけある作品。作品IDは m2-…）を、そのあとで読む
// 出典：メディア芸術データベースデータセット（国立アートリサーチセンター）を編集・加工（作り方は tools/classic.py）、
//       立川まんがぱーくの蔵書検索（tools/mangapark.py）、Wikidata（tools/wikidata.py）、雑誌に載った作品（tools/magazine.py）
// 掲載誌（magazine）は、Wikidata で分かる作品だけに入っている
// 巻数が 0 の作品は、単行本の情報がない作品（雑誌に載った作品など）
import { app } from './state.js';

// 読者層（レーベル・掲載誌からの推定）。データには番号で入っている（scripts/label-tags.mjs の AUDIENCES と同じ並び）
export const AUDIENCES = ['', '子ども', '少年', '少女', '青年', '女性'];

export const isClassicId = (id) => /^m[23]?-[CTQN]\w+$/.test(id || '');
const isAdultId = (id) => /^m3-/.test(id || '');
const isMoreId = (id) => /^m2-/.test(id || '');
// id を渡すと、その作品が入っているファイルを読み終えたか。渡さなければ、先に読むほうを読み終えたか
export const classicsReady = (id) => !!(isAdultId(id) ? app.ix?.classicsAdult : isMoreId(id) ? app.ix?.classicsMore : app.ix?.classics);
export const classicsAllReady = () => !!(app.ix?.classics && app.ix?.classicsMore);

// ---- 端末に残す（2回目からは取り直さない）----
// master.json にある「中身の印」（files）が同じあいだは、端末に残した分をそのまま使う。中身が変わったら取り直して、古い分を消す。
// 残す場所はブラウザーの Cache Storage。使えない環境（プライベートブラウズの一部など）では、これまでどおり毎回サーバーから取る
const DATA_CACHE = 'tsuzuki-data-v1';
const verOf = (file) => app.master?.files?.[file.split('/').pop()] || '';
async function getJson(file) {
  const ver = verOf(file);
  if (ver && typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(DATA_CACHE);
      const key = `${file}?v=${ver}`;
      const hit = await cache.match(key);
      if (hit) return await hit.json();
      const res = await fetch(key, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`昔の作品のデータを取得できませんでした（${res.status}）`);
      const copy = res.clone();
      const d = await res.json();
      // 残すのに失敗しても（容量がないなど）、読めた分はそのまま使う
      cache.put(key, copy).then(async () => {
        for (const k of await cache.keys()) { const u = new URL(k.url); if (u.pathname.endsWith('/' + file) && u.search !== `?v=${ver}`) await cache.delete(k); }
      }).catch(() => {});
      return d;
    } catch (e) { if (/取得できません/.test(e.message)) throw e; /* 端末に残す仕組みが使えないときは、下の取り方で */ }
  }
  const res = await fetch(file, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`昔の作品のデータを取得できませんでした（${res.status}）`);
  return res.json();
}
// 昔の作品のデータ（成人向けを除く3つ）が、いまの中身で端末に残っているか。残っていれば、通信なしですぐ読める
export async function classicsOnDevice() {
  if (typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(DATA_CACHE);
    for (const f of ['data/classic.json', 'data/classic-more.json', 'data/classic-rest.json']) {
      if (!verOf(f) || !(await cache.match(`${f}?v=${verOf(f)}`))) return false;
    }
    return true;
  } catch { return false; }
}

function loader(files, prefix, slot) {
  let loading = null;
  return () => {
    if (loading) return loading;
    loading = (async () => {
      const list = [];
      for (const file of files) {
      const d = await getJson(file);
      const k = Object.fromEntries(d.keys.map((x, i) => [x, i]));
      for (const r of d.rows) list.push({
        work_id: prefix + r[k.id], title: r[k.title], title_kana: r[k.kana], format: '単行本', volumes_complete: true, is_classic: true,
        authors: r[k.authors] ? r[k.authors].split('、').map(name => ({ name, role: '' })) : [],
        publisher: r[k.publisher], magazine: k.mag === undefined ? '' : (r[k.mag] || ''), label: k.label === undefined ? '' : r[k.label], volume_count: r[k.volumes] || 0, year: r[k.year] || null, read_at: [],
        tags: k.tags !== undefined && r[k.tags] ? r[k.tags].split(' ') : undefined, // Wikidata のジャンルと、レーベル・掲載誌から付けた成分
        audience: AUDIENCES[r[k.aud] || 0] || '', // 読者層
        from_ndl: String(r[k.id]).startsWith('N'), // 国立国会図書館のデータから足した作品（2022年〜）
        from_wiki: String(r[k.id]).startsWith('Q'), // Wikidata から足した作品
        is_adult: prefix === 'm3-', // BL・TL・成人向け（設定で選んだ人だけが読むファイルの作品）
        from_library: String(r[k.id]).startsWith('T'), // 立川まんがぱーくの蔵書検索から足した作品
      });
      }
      for (const w of list) if (!app.ix.works.has(w.work_id)) app.ix.works.set(w.work_id, w);
      app.ix[slot] = list;
      return list;
    })();
    loading.catch(() => { loading = null; }); // 失敗したら、次のときにもう一度試す
    return loading;
  };
}
const loadMain = loader(['data/classic.json'], 'm-', 'classics');
const loadMore = loader(['data/classic-more.json', 'data/classic-rest.json'], 'm2-', 'classicsMore');
// id を渡すと、その作品が入っているファイルまで読む。渡さなければ、先に読むほうだけ
// BL・TL・成人向け（data/classic-adult.json、作品IDは m3-…）。設定で「表示する」を選んだ人と、その中の作品を記録している人だけが読む
const loadAdult = loader(['data/classic-adult.json'], 'm3-', 'classicsAdult');
export const loadClassicsAdult = () => loadAdult();
export const adultReady = () => !!app.ix?.classicsAdult;
export const loadClassics = (id) => (isAdultId(id) ? loadMain().then(loadAdult) : isMoreId(id) ? loadMain().then(loadMore) : loadMain());
export const loadClassicsMore = () => loadMain().then(loadMore);

// 巻の一覧（1巻〜）は、その作品を画面に出すときに作る（全作品分を先に作ると重いため）
export function ensureVolumes(workId) {
  const w = app.ix.works.get(workId);
  if (!w?.is_classic || app.ix.volumesByWork.has(workId)) return;
  const vols = Array.from({ length: w.volume_count }, (_, i) => ({ volume_id: `${workId}-v${i + 1}`, work_id: workId, number: i + 1 }));
  app.ix.volumesByWork.set(workId, vols);
  for (const v of vols) app.ix.volumes.set(v.volume_id, v);
}

// 昔の雑誌連載・単行本の作品（data/classic.json、約1万8千作品）。
// 数が多いので、アプリを開いたときには読まず、検索を始めたときと、その中の作品を記録しているときだけ読む。
// 出典：メディア芸術データベースデータセット（国立アートリサーチセンター）を編集・加工（作り方は tools/classic.py）
import { app } from './state.js';

export const isClassicId = (id) => /^m-C\d+$/.test(id || '');
let loading = null;
export const classicsReady = () => !!app.ix?.classics;

export function loadClassics() {
  if (loading) return loading;
  loading = (async () => {
    const res = await fetch('data/classic.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`昔の作品のデータを取得できませんでした（${res.status}）`);
    const d = await res.json();
    const k = Object.fromEntries(d.keys.map((x, i) => [x, i]));
    const list = d.rows.map(r => ({
      work_id: 'm-' + r[k.id], title: r[k.title], title_kana: r[k.kana], format: '単行本', volumes_complete: true, is_classic: true,
      authors: r[k.authors] ? r[k.authors].split('、').map(name => ({ name, role: '' })) : [],
      publisher: r[k.publisher], magazine: '', label: r[k.label], volume_count: r[k.volumes], year: r[k.year] || null, read_at: [],
    }));
    for (const w of list) if (!app.ix.works.has(w.work_id)) app.ix.works.set(w.work_id, w);
    app.ix.classics = list;
    return list;
  })();
  loading.catch(() => { loading = null; }); // 失敗したら、次のときにもう一度試す
  return loading;
}

// 巻の一覧（1巻〜）は、その作品を画面に出すときに作る（全作品分を先に作ると重いため）
export function ensureVolumes(workId) {
  const w = app.ix.works.get(workId);
  if (!w?.is_classic || app.ix.volumesByWork.has(workId)) return;
  const vols = Array.from({ length: w.volume_count }, (_, i) => ({ volume_id: `${workId}-v${i + 1}`, work_id: workId, number: i + 1 }));
  app.ix.volumesByWork.set(workId, vols);
  for (const v of vols) app.ix.volumes.set(v.volume_id, v);
}

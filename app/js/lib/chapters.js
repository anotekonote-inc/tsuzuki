// 巡回で取り込んだ作品の「話の一覧」は、作品ごとに別ファイル（data/chapters/<作品ID>.json）にしている。
// master.json を軽くするため。作品詳細を開いたときにだけ読み込み、索引（app.ix）に足す。
import { app } from '../state.js';

const loaded = new Map(); // 作品ID → 'ok' | 'error'

export const chaptersState = (workId) => loaded.get(workId) || null;
export const needsChapterFile = (work) => !!(work && work.ch && !loaded.has(work.work_id));

export async function loadChapterFile(workId) {
  const work = app.ix.works.get(workId);
  try {
    // ?v= に最新話の日付と話数を付け、更新があった日だけ新しく取りに行く
    const v = encodeURIComponent(`${work.ch.n}-${work.ch.last || ''}`);
    const res = await fetch(`data/chapters/${encodeURIComponent(workId)}.json?v=${v}`);
    if (!res.ok) throw new Error(String(res.status));
    const rows = await res.json();
    const list = app.ix.chaptersByWork.get(workId) || [];
    const have = new Set(list.map(c => c.chapter_id));
    for (const c of rows) {
      const ch = { work_id: workId, volume_id: null, ...c };
      if (have.has(ch.chapter_id)) continue;
      app.ix.chapters.set(ch.chapter_id, ch);
      list.push(ch);
    }
    list.sort((a, b) => a.sort_order - b.sort_order);
    list.forEach((c, i) => app.ix.chapterPos.set(c.chapter_id, i));
    app.ix.chaptersByWork.set(workId, list);
    loaded.set(workId, 'ok');
  } catch {
    loaded.set(workId, 'error');
  }
}

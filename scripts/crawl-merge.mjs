// 巡回の結果（data/crawl/*.json）を、管理表から作ったアプリ用データに足す。
// 決まり
//   - 管理表が優先。管理表の作品と同じ作品（URLか作品名が一致）なら、管理表に話が1件もないときだけ巡回の話を足す。
//   - 管理表にない連載は「Web連載」の作品として足す（確認済み扱い。公式サイトの表示をそのまま使うため）。
//   - 2回目以降の巡回で初めて見つけた連載（30日以内）は「新連載」として新着に出す。
//   - 読切は読切として出す。話のない項目（コインレンタルの案内など）は足さない。
import { readdir, readFile } from 'node:fs/promises';

const NEW_DAYS = 30;
const SKIP_TITLE = /コインレンタル|グリーティングカード/;
// 宣伝の回（「1巻コミックPR」など）は話として数えない
const SKIP_CHAPTER = /PR$|PR[＆&]|コミックPR|お知らせ|告知/;
const norm = s => (s || '').normalize('NFKC').replace(/[\s　・、。！!？?「」『』（）()【】~〜\-－]/g, '').toLowerCase();
const isoDate = d => d ? d.replace(/\//g, '-') : null;

export async function loadCrawls(dir = 'data/crawl') {
  let files = [];
  try { files = (await readdir(dir)).filter(f => f.endsWith('.json')); } catch { return []; }
  return Promise.all(files.map(async f => JSON.parse(await readFile(`${dir}/${f}`, 'utf8'))));
}

export function mergeCrawls(master, crawls, now = new Date()) {
  const notes = [];
  const byTitle = new Map(master.works.map(w => [norm(w.title), w]));
  const chapterCount = new Map();
  for (const c of master.chapters) chapterCount.set(c.work_id, (chapterCount.get(c.work_id) || 0) + 1);
  const urlOwner = (site, id) => master.works.find(w =>
    [w.source_url, ...(w.read_at || []).map(r => r.url)].some(u => u && u.includes(`${site.host}/manga/${id}/`)));

  for (const crawl of crawls) {
    const site = crawl.site;
    if (!master.sites.some(s => s.site_id === site.site_id)) master.sites.push({ site_id: site.site_id, name: site.name, url: site.url });
    let added = 0, merged = 0, shots = 0, cands = 0;
    for (const [id, t] of Object.entries(crawl.titles)) {
      const chs = (t.chapters || []).filter(c => !SKIP_CHAPTER.test(c.label) && !SKIP_CHAPTER.test(c.subtitle || ''));
      if (!chs.length || SKIP_TITLE.test(t.title)) continue;
      const wid = `${site.site_id === 'manga-one' ? 'mo' : site.site_id}-${id}`;
      const author = (t.authors || []).join('、');
      if (t.kind === '読切' && chs.length <= 2) {
        master.oneshots.push({ oneshot_id: wid, title: t.title, site_id: site.site_id, url: t.url, author, published_at: isoDate(chs[0].date), award_name: null, award_rank: null, cover: null });
        shots++;
        continue;
      }
      const sheet = urlOwner(site, id) || byTitle.get(norm(t.title));
      const target = sheet ? sheet.work_id : wid;
      const toChapters = () => chs.map((c, i) => ({
        chapter_id: `${wid}-${c.cid || i + 1}`, work_id: target, volume_id: null, sort_order: i + 1,
        label: `${c.label}${c.subtitle ? ' ' + c.subtitle : ''}${c.badge === '先読' ? '（先読）' : ''}`,
        release_date: isoDate(c.date), early: c.badge === '先読', provisional: false, _crawl: true,
      }));
      const nums = chs.filter(c => c.badge !== '先読').map(c => Number((c.label.match(/第(\d+)話/) || [])[1])).filter(n => n > 0);
      const latest = nums.length ? Math.max(...nums) : null;
      if (sheet) {
        // 読める場所や形式は管理表が決める。話を足すのは、管理表でWeb連載の作品に話が1件もないときだけ
        if (sheet.format === 'Web連載' && !chapterCount.get(sheet.work_id)) { master.chapters.push(...toChapters()); merged++; }
        if (sheet.latest_chapter == null && latest) sheet.latest_chapter = latest;
        notes.push(`${site.name}「${t.title}」は管理表の作品（${sheet.work_id}）として扱いました`);
        continue;
      }
      master.works.push({
        work_id: wid, title: t.title, title_kana: '', format: 'Web連載', volumes_complete: false, latest_chapter: latest,
        authors: (t.authors || []).map(name => ({ name, role: '' })), publisher: site.publisher || '', magazine: site.name,
        cover_color: null, cover_color_bottom: null, read_at: [], site_id: site.site_id, url: t.url,
        schedule: t.schedule || '', finished: !!t.unlisted, provisional: false, from_crawl: true,
      });
      master.chapters.push(...toChapters());
      added++;
      const days = (now - new Date(t.first_seen_at)) / 86400e3;
      if (!t.baseline && days <= NEW_DAYS) {
        master.candidates.push({ candidate_id: wid, title: t.title, site_id: site.site_id, url: t.url, author, first_seen_at: t.first_seen_at.slice(0, 10), cover: null });
        cands++;
      }
    }
    notes.unshift(`${site.name}：作品を ${added}件足し、管理表の ${merged}件に話を足しました。読切 ${shots}件・新連載 ${cands}件（最終巡回 ${crawl.last_run?.at || '不明'}）`);
  }
  return notes;
}

// 巡回で足した話を、作品ごとの別ファイルに分ける（master.json を軽くするため）。
// master の作品には ch: { n: 話数, last: 最新話の日付 } だけを残す。アプリは作品詳細を開いたときに読み込む。
export function splitCrawledChapters(master) {
  const files = new Map();
  const keep = [];
  for (const c of master.chapters) {
    if (!c._crawl) { keep.push(c); continue; }
    const { work_id, volume_id, provisional, _crawl, early, ...rest } = c;
    if (early) rest.early = true;
    if (!files.has(work_id)) files.set(work_id, []);
    files.get(work_id).push(rest);
  }
  master.chapters = keep;
  const byId = new Map(master.works.map(w => [w.work_id, w]));
  for (const [wid, list] of files) {
    const w = byId.get(wid);
    const sheetCount = keep.filter(c => c.work_id === wid).length;
    const last = list.reduce((m, c) => (c.release_date && c.release_date > m ? c.release_date : m), '');
    if (w) w.ch = { n: list.length + sheetCount, last };
  }
  return files;
}

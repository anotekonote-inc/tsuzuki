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
  try { files = (await readdir(dir)).filter(f => f.endsWith('.json') && f !== 'sheet-colors.json' && f !== 'memo.json'); } catch { return []; }
  return Promise.all(files.map(async f => JSON.parse(await readFile(`${dir}/${f}`, 'utf8'))));
}

export function borrowColors(master, crawls) {
  const byTitle = new Map();
  for (const c of crawls) for (const t of Object.values(c.titles)) if (t.colors && t.title && !byTitle.has(norm(t.title))) byTitle.set(norm(t.title), t.colors);
  for (const w of master.works) {
    const colors = !w.cover_color && byTitle.get(norm(w.title));
    if (colors) [w.cover_color, w.cover_color_bottom] = [colors[0], w.cover_color_bottom || colors[1]];
  }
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
    if (!master.sites.some(s => s.site_id === site.site_id)) master.sites.push({ site_id: site.site_id, name: site.name, url: site.url, publisher: site.publisher || '' });
    let added = 0, merged = 0, shots = 0, cands = 0;
    // サイトマップから読んだサイトは、同じ作品の別の巻のページが並ぶことがある。作品名が同じものは1つにまとめる
    const seenTitles = new Set();
    for (const [id, t] of Object.entries(crawl.titles)) {
      const chs = (t.chapters || []).filter(c => !SKIP_CHAPTER.test(c.label) && !SKIP_CHAPTER.test(c.subtitle || ''));
      // 話の一覧がない作品は載せない。ただしサイトマップから読んだサイト（generic）は、話がなくても作品として載せる
      if ((!chs.length && !t.generic) || !t.title || SKIP_TITLE.test(t.title)) continue;
      // カドコミは作品数が非常に多いので、いまは連載中の作品だけ載せる（完結作品はデータが軽くなる仕組みができてから）
      if (site.site_id === 'kadocomi' && t.status !== 'ongoing') continue;
      // 成人向け（R18）と示された作品は載せない。カドコミの「adult」は大人向け（青年向けなど）で、成人向けではないので載せる
      if (t.rating && /r-?18|adult_only|x_rated/i.test(t.rating)) continue;
      // 日本語以外の版（「English Ver.」など）は、元の作品と重なるので載せない
      if (t.language && t.language !== 'ja') continue;
      if (t.generic) { const k = norm(t.title); if (seenTitles.has(k)) continue; seenTitles.add(k); }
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
        // 色は管理表が空のときだけ、作品画像から取った色を使う
        if (!sheet.cover_color && t.colors) { sheet.cover_color = t.colors[0]; sheet.cover_color_bottom = sheet.cover_color_bottom || t.colors[1]; }
        notes.push(`${site.name}「${t.title}」は管理表の作品（${sheet.work_id}）として扱いました`);
        continue;
      }
      master.works.push({
        work_id: wid, title: t.title, title_kana: '', format: 'Web連載', volumes_complete: false, latest_chapter: latest,
        authors: (t.authors || []).map(name => ({ name, role: '' })), publisher: site.publisher || '', magazine: site.name,
        cover_color: t.colors?.[0] || null, cover_color_bottom: t.colors?.[1] || null, read_at: [], site_id: site.site_id, url: t.url,
        schedule: t.schedule || '', finished: !!t.unlisted, provisional: false, from_crawl: true,
        site_total: t.total && t.total > chs.length ? t.total : null,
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
    if (w) w.ch = { n: list.length + sheetCount, last, ...(w.site_total ? { total: w.site_total } : {}) };
    if (w) delete w.site_total;
  }
  return files;
}

// 「URLメモ」の結果を足し、管理表に返す結果の表（memo-status.csv）を作る。
//   部品のあるサイトのURL → そのサイトの作品として既に足してある（作品IDを返すだけ）
//   ほかのサイトのURL → 「仮」のWeb連載として足す。メモに「読切」とあれば読切として足す
//   同じURLの作品が管理表や巡回の結果にすでにあれば、新しくは足さない
export function mergeMemo(master, memo, crawls) {
  const rows = [['url', 'status', 'work_id', 'result']];
  if (!memo) return rows;
  const key = u => { try { const x = new URL(u); return (x.hostname.replace(/^www\./, '') + x.pathname).replace(/\/$/, ''); } catch { return u; } };
  const owner = new Map();
  for (const w of master.works) for (const u of [w.url, w.source_url, ...(w.read_at || []).map(r => r.url)]) if (u) owner.set(key(u), w.work_id);
  for (const o of master.oneshots) if (o.url) owner.set(key(o.url), o.oneshot_id);
  const prefix = Object.fromEntries(crawls.map(c => [c.site.site_id, c.site.site_id === 'manga-one' ? 'mo' : c.site.site_id]));
  const hash = s => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return (h >>> 0).toString(36); };
  for (const [url, it] of Object.entries(memo.items)) {
    const out = (status, wid, result) => { rows.push([it.raw || url, status, wid, result]); if (it.raw && it.raw !== url) rows.push([url, status, wid, result]); };
    if (it.status === 'x' || it.status === 'robots' || it.status === 'site') { out('読めない', '', it.note); continue; }
    if (it.status === 'error') { out(it.tries >= 3 ? '読めない' : '再挑戦待ち', '', `読み取りに失敗：${it.error}`); continue; }
    if (it.site_id) {
      const wid = `${prefix[it.site_id] || it.site_id}-${it.site_title_id}`;
      const found = master.works.find(w => w.work_id === wid) || master.oneshots.find(o => o.oneshot_id === wid);
      out(found ? '登録済み' : '処理中', found ? wid : '', `${it.site}「${it.title}」`);
      continue;
    }
    const have = owner.get(key(it.final_url || url)) || owner.get(key(url));
    if (have) { out('登録済み', have, `すでにある作品と同じURLでした（${it.title}）`); continue; }
    const wid = `memo-${hash(key(it.final_url || url))}`;
    // 部品のないサイトも、サイト名で見分けられるよう「サイト」として登録する
    const origin = new URL(it.final_url || url);
    const sid = `web-${origin.hostname.replace(/^www\./, '').replace(/[^a-z0-9]+/gi, '-')}`;
    if (!master.sites.some(x => x.site_id === sid)) master.sites.push({ site_id: sid, name: it.site || origin.hostname, url: origin.origin + '/' });
    if (/読切/.test(it.memo || '')) {
      master.oneshots.push({ oneshot_id: wid, title: it.title, site_id: sid, url: it.final_url || url, author: it.author || '', published_at: (it.first_seen_at || '').slice(0, 10) || null, award_name: null, award_rank: null, cover: null, provisional: true, site_name: it.site });
    } else {
      master.works.push({
        work_id: wid, title: it.title, title_kana: '', format: 'Web連載', volumes_complete: false, latest_chapter: null,
        authors: it.author ? [{ name: it.author, role: '' }] : [], publisher: '', magazine: it.site,
        cover_color: null, cover_color_bottom: null, read_at: [],
        site_id: sid, url: it.final_url || url, provisional: true, from_memo: true,
      });
    }
    owner.set(key(it.final_url || url), wid);
    out('追加（仮）', wid, `${it.site}「${it.title}」を${/読切/.test(it.memo || '') ? '読切' : 'Web連載'}として足しました。題名などは管理表で直せます`);
  }
  return rows;
}

// 巡回で足した作品を、短い配列の形にまとめる（同じ項目名を何千回も書かないため。アプリ側で元の形に戻す）
// 並び：[作品ID, 作品名, 作家（タブ区切り）, サイトID, URL（サイトのURLからの続き）, 上の色, 下の色, 最新話, 話数, 最新話の日付, サイト上の全話数, 更新曜日, 完結/一覧から消えた, 仮]
export const COMPACT_KEYS = ['work_id', 'title', 'authors', 'site_id', 'url', 'cover_color', 'cover_color_bottom', 'latest_chapter', 'ch_n', 'ch_last', 'ch_total', 'schedule', 'finished', 'provisional'];
export function compactWorks(master) {
  const site = new Map(master.sites.map(x => [x.site_id, x]));
  const keep = [], rows = [];
  for (const w of master.works) {
    if (!w.from_crawl && !w.from_memo) { keep.push(w); continue; }
    const base = site.get(w.site_id)?.url || '';
    const url = w.url && base && w.url.startsWith(base) ? w.url.slice(base.length) : (w.url || '');
    rows.push([w.work_id, w.title, (w.authors || []).map(a => a.name).join('\t'), w.site_id || '', url,
      (w.cover_color || '').replace('#', ''), (w.cover_color_bottom || '').replace('#', ''), w.latest_chapter ?? 0,
      w.ch?.n ?? 0, w.ch?.last || '', w.ch?.total ?? 0, w.schedule || '', w.finished ? 1 : 0, w.provisional ? 1 : 0]);
  }
  master.works = keep;
  master.works_c = { keys: COMPACT_KEYS, rows };
  return rows.length;
}

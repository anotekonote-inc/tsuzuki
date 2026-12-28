// 管理表（ウェブに公開したCSV）を読み、点検して、アプリ用の master.json を作る。
//
// 使い方
//   node scripts/build.mjs                 … 公開CSVを読んで dist/ に書き出す
//   node scripts/build.mjs --from <フォルダ> … 手元のCSV（works.csv など）で試す
//
// エラーが1件でもあれば master.json を作らず、終了コード1で止まる（前日のデータのまま）。
// 結果は dist/check-report.txt にも書く。
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { parseCSV } from './csv.mjs';
import { SPEC, checkAll } from './rules.mjs';
import { loadCrawls, mergeCrawls, splitCrawledChapters, mergeSameWorks, mergeMemo, mergeHand, compactWorks, borrowColors, sheetSchedules } from './crawl-merge.mjs';
import { toCSV } from './csv.mjs';

const config = JSON.parse(await readFile(new URL('../sheet.config.json', import.meta.url), 'utf8'));
const args = process.argv.slice(2);
const fromDir = args.includes('--from') ? args[args.indexOf('--from') + 1] : null;
const OUT = 'dist';

async function loadTables() {
  const tables = {};
  for (const tab of Object.keys(SPEC)) {
    let text;
    if (fromDir) {
      text = await readFile(join(fromDir, `${tab}.csv`), 'utf8');
    } else {
      const url = `${config.published_base}?gid=${config.gids[tab]}&single=true&output=csv`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`「${tab}」タブのCSVを読めませんでした（HTTP ${res.status}）`);
      text = await res.text();
      if (text.trimStart().startsWith('<')) throw new Error(`「${tab}」タブのCSVの代わりにWebページが返ってきました。ウェブへの公開が止まっていないか確かめてください`);
    }
    tables[tab] = parseCSV(text);
  }
  return tables;
}

// 「高橋留美子（作）、山田花子（作画）」→ [{ name, role }]
function parseAuthors(s) {
  if (!s) return [];
  return s.split(/[、,／\/]/).map(x => x.trim()).filter(Boolean).map(x => {
    const m = x.match(/^(.+?)[（(]([^）)]+)[）)]$/);
    return m ? { name: m[1].trim(), role: m[2].trim() } : { name: x, role: '' };
  });
}

// 日本時間の今日から、今のクール（2026-autumn など）を出す
function currentCour(now) {
  const jst = new Date(now.getTime() + 9 * 3600 * 1000);
  const y = jst.getUTCFullYear(), m = jst.getUTCMonth() + 1;
  const [id, label] = m <= 3 ? ['winter', '冬（1〜3月）'] : m <= 6 ? ['spring', '春（4〜6月）'] : m <= 9 ? ['summer', '夏（7〜9月）'] : ['autumn', '秋（10〜12月）'];
  return { id: `${y}-${id}`, label: `${y}年${label}` };
}

function toMaster(T, now) {
  const kari = o => o.check_status === '仮';
  const placesByWork = new Map();
  for (const p of T.read_places) {
    if (!placesByWork.has(p.work_id)) placesByWork.set(p.work_id, []);
    placesByWork.get(p.work_id).push(p.url ? { app_id: p.app_id, url: p.url } : { app_id: p.app_id });
  }
  const iso = new Date(now.getTime() + 9 * 3600 * 1000).toISOString().replace('Z', '+09:00').replace(/\.\d+/, '');
  return {
    format: 'tsuzuki-master',
    schema_version: 2,
    generated_at: iso,
    current_cour: currentCour(now),
    works: T.works.map(w => ({
      work_id: w.work_id, title: w.title, title_kana: w.title_kana, format: w.format,
      volumes_complete: !!w.volumes_complete, latest_chapter: w.latest_chapter,
      authors: parseAuthors(w.authors), publisher: w.publisher, magazine: w.magazine, cover_color: w.cover_color || null, cover_color_bottom: w.cover_color_bottom || null,
      read_at: placesByWork.get(w.work_id) || [], provisional: kari(w),
    })),
    volumes: T.volumes.map(v => ({
      volume_id: v.volume_id, work_id: v.work_id, number: v.number, label: v.label, isbn: v.isbn,
      release_date: v.release_date, release_month: v.release_month,
      chapters_complete: !!v.chapters_complete, provisional: kari(v),
    })),
    chapters: T.chapters.map(c => ({
      chapter_id: c.chapter_id, work_id: c.work_id, volume_id: c.volume_id, sort_order: c.sort_order,
      label: c.label, provisional: kari(c),
    })),
    anime_seasons: T.anime_seasons.map(s => ({
      season_id: s.season_id, work_id: s.work_id, sort_order: s.sort_order, name: s.name, kind: s.kind,
      episode_count: s.episode_count, cour: s.cour, start_date: s.start_date,
      continue_volume_id: s.continue_volume_id, continue_chapter_no: s.continue_chapter_no,
      // 続きのメモが「確認済み」で始まっていれば、続きは確定とみなす（シーズン自体の確認状況とは別に扱う）
      continue_provisional: !(s.continue_note || '').startsWith('確認済み'),
      provisional: kari(s),
    })),
    anime_episodes: T.anime_episodes.map(e => ({
      episode_id: e.episode_id, season_id: e.season_id, sort_order: e.sort_order, label: e.label,
      coverage_status: e.coverage_status, continuation_chapter_id: e.continuation_chapter_id, air_date: e.air_date,
    })),
    mappings: T.mappings.map(m => ({
      mapping_id: m.mapping_id, season_id: m.season_id, episode_id: m.episode_id,
      chapter_from_id: m.chapter_from_id, chapter_to_id: m.chapter_to_id, kind: m.kind,
    })),
    reading_apps: T.reading_apps.map(a => ({ app_id: a.app_id, name: a.name, sort_order: a.sort_order })),
    // 新着（Web連載の新連載・読切）は、まだ管理表にない。アプリが空として扱えるよう空の配列を入れる
    sites: [], candidates: [], oneshots: [],
    update_log: { last_success_at: iso, last_run_at: iso, last_status: '成功' },
  };
}

const now = new Date();
await mkdir(OUT, { recursive: true });
let tables;
try { tables = await loadTables(); }
catch (e) {
  const msg = `読み込みに失敗しました：${e.message}`;
  await writeFile(join(OUT, 'check-report.txt'), msg + '\n');
  console.error(msg);
  process.exit(1);
}
const { T, issues } = checkAll(tables);
const errors = issues.filter(i => i[0] === 'エラー');
const lines = issues.map(i => `${i[0]}\t${i[1]}\t${i[2]}行目\t${i[3]}\t${i[4]}`);
const summary = errors.length
  ? `点検：エラー ${errors.length}件、注意 ${issues.length - errors.length}件。master.json は作りません（前日のデータのまま）。`
  : `点検：エラーなし（注意 ${issues.length}件）。master.json を作りました。`;
await writeFile(join(OUT, 'check-report.txt'), [summary, ...lines].join('\n') + '\n');
console.log(summary);
lines.forEach(l => console.log(l));
if (errors.length) process.exit(1);

const master = toMaster(T, now);
// 巡回の結果を足す（管理表の値が優先）
// 管理表の作品の色：管理表が空のときだけ、1巻の書影から取った色を使う（crawlers/sheet-colors.mjs）
try {
  const sc = JSON.parse(await readFile('data/crawl/sheet-colors.json', 'utf8')).works;
  for (const w of master.works) if (!w.cover_color && sc[w.work_id]?.colors) [w.cover_color, w.cover_color_bottom] = [sc[w.work_id].colors[0], w.cover_color_bottom || sc[w.work_id].colors[1]];
} catch { /* まだなければ何もしない */ }
// 「色の上書き」タブ（巡回で足した作品の色を手で直す場所）。読めなければ何もしない
// 「色の上書き」「手入力」のような、なくても動くタブを読む（読めないときは空のまま進む）
async function optionalTab(gid) {
  if (fromDir) return [];
  try {
    const res = await fetch(`${config.published_base}?gid=${gid}&single=true&output=csv`);
    const text = await res.text();
    if (!res.ok || text.trimStart().startsWith('<')) return [];
    return parseCSV(text).slice(2);
  } catch { return []; }
}
const crawls = (await loadCrawls()).filter(c => c.site && c.titles);
const crawlNotes = mergeCrawls(master, crawls, now);
// 管理表の作品でまだ色がないものは、同じ作品名の巡回データ（完結などで一覧に載せないものも含む）の色を借りる
borrowColors(master, crawls);
sheetSchedules(master); // 管理表の作品の連載日（雑誌の発売日）
const hexOk = v => /^#[0-9A-Fa-f]{6}$/.test((v || '').trim());
const overrides = (await optionalTab(15)).filter(r => r[0]);
for (const [wid, , top, bottom] of overrides) {
  if (!wid) continue;
  const w = master.works.find(x => x.work_id === wid.trim());
  if (!w) { crawlNotes.push(`色の上書き：作品ID「${wid}」が見つかりません`); continue; }
  if (hexOk(top)) w.cover_color = top.trim().toUpperCase();
  if (hexOk(bottom)) w.cover_color_bottom = bottom.trim().toUpperCase();
}
if (overrides.length) crawlNotes.push(`色の上書き：${overrides.length}件`);
crawlNotes.forEach(l => console.log('巡回：' + l));
await writeFile(join(OUT, 'check-report.txt'), crawlNotes.map(l => '巡回\t' + l).join('\n') + '\n', { flag: 'a' });
// 「URLメモ」の結果を足し、管理表が読む結果の表を書く
let memo = null;
try { memo = JSON.parse(await readFile('data/crawl/memo.json', 'utf8')); } catch {}
const memoRows = mergeMemo(master, memo, crawls);
// 「手入力」タブ（作品名・作者・サイト名・URL・連載曜日）
mergeHand(master, await optionalTab(16)).forEach(l => console.log('手入力：' + l));
// 手元で書き写した作品リスト（data/hand-list.csv）。「手入力」タブに同じ作品があれば、そちらを優先する。ファイルを消せば丸ごと外れる
// アプリに載せない作品（data/exclude.txt）
const excluded = new Set((await readFile('data/exclude.txt', 'utf8').catch(() => '')).split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#')));
const handList = await readFile('data/hand-list.csv', 'utf8').then(t => parseCSV(t).slice(1).filter(r => !excluded.has((Array.isArray(r) ? r[0] : r.title || '').trim())), () => []);
mergeHand(master, handList, { fromList: true }).forEach(l => console.log('作品リスト：' + l));
await writeFile(join(OUT, 'memo-status.csv'), toCSV(memoRows));
console.log(`URLメモ：${memoRows.length - 1}行の結果を書きました`);
{ const n = mergeSameWorks(master); if (n) console.log(`同じ作品（作品名も作者も同じ）${n}件を、1つにまとめました`); }
// 巡回で足した話は作品ごとのファイルへ（dist/chapters/<作品ID>.json）
const chapterFiles = splitCrawledChapters(master);
await rm(join(OUT, 'chapters'), { recursive: true, force: true });
await mkdir(join(OUT, 'chapters'), { recursive: true });
for (const [wid, list] of chapterFiles) await writeFile(join(OUT, 'chapters', `${wid}.json`), JSON.stringify(list));
console.log(`話の一覧を作品ごとのファイルに分けました：${chapterFiles.size}件`);
// 作品を読みの順に並べておく（アプリが開くたびに並べ替えなくて済むように）
const coll = new Intl.Collator('ja');
master.works.sort((a, b) => coll.compare(a.title_kana || a.title, b.title_kana || b.title));
const totalWorks = master.works.length;
// 昔の作品（data/classic.json）。管理表・巡回の作品と、作品名も作者も同じものは除いて別のファイルにする（アプリは検索のときだけ読む）
const plain = s => (s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
const taken = new Map();
for (const w of master.works) { if (w.from_list) continue; const k = plain(w.title); if (!taken.has(k)) taken.set(k, new Set()); for (const a of w.authors || []) taken.get(k).add(plain(a.name)); }
const classic = JSON.parse(await readFile('data/classic.json', 'utf8'));
classic.rows = classic.rows.filter(r => { const t = taken.get(plain(r[1])); return !t || !r[3].split('、').some(a => t.has(plain(a))); });
// 除いた作品の読みがなは、巡回の作品に移す（「ワンピース」で ONE PIECE が見つかるように）
const kanaOf = new Map(JSON.parse(await readFile('data/classic.json', 'utf8')).rows.map(r => [plain(r[1]), r]));
for (const w of master.works) {
  const r = !w.title_kana && kanaOf.get(plain(w.title));
  if (r && r[2] && plain(r[2]) !== plain(w.title) && (w.authors || []).some(a => r[3].split('、').map(plain).includes(plain(a.name)))) w.title_kana = r[2];
}
await writeFile(join(OUT, 'classic.json'), JSON.stringify(classic));
console.log(`昔の作品 ${classic.rows.length}件を classic.json に分けました`);
// 1〜2巻の作品（data/classic-more.json）と、立川まんがぱーくの蔵書にだけある作品（data/mangapark.json）は、あとから読むファイルへ。
// 管理表・巡回・上の classic.json と、作品名も作者も同じものは除く。どちらのファイルも、消せば丸ごと外れる
{
  const readRows = (f) => readFile(f, 'utf8').then(t => JSON.parse(t).rows, () => []);
  for (const r of classic.rows) { const k = plain(r[1]); if (!taken.has(k)) taken.set(k, new Set()); for (const a of r[3].split('、')) taken.get(k).add(plain(a)); }
  // 読みがなが作品名と同じ（かなの違いだけ）なら省く。検索は、ひらがな・カタカナを同じに扱う
  const sound = s => plain(s).replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
  // 蔵書検索のほうが巻数の多い作品は、巻数をそちらに合わせる（上の2つのデータは2022年ごろまでのため）
  const libRows = await readRows('data/mangapark.json');
  const libVols = new Map();
  for (const r of libRows) for (const a of r[3].split('、')) libVols.set(`${plain(r[1])}/${plain(a)}`, r[6]);
  const newer = (title, authors, n) => Math.max(n, ...authors.split('、').map(a => libVols.get(`${plain(title)}/${plain(a)}`) || 0));
  let grown = 0;
  for (const r of classic.rows) { const n = newer(r[1], r[3], r[6]); if (n > r[6]) { r[6] = n; grown++; } }
  await writeFile(join(OUT, 'classic.json'), JSON.stringify(classic));
  const rows = [];
  let fromLibrary = 0;
  for (const [file, lib] of [['data/classic-more.json', false], ['data/mangapark.json', true]]) {
    for (const r of await readRows(file)) {
      const [id, title, kana, authors, publisher, , volumes, year] = r;
      if (excluded.has(title)) continue;
      const k = plain(title), t = taken.get(k), names = authors.split('、').map(plain);
      if (t && (names.some(a => t.has(a)) || (lib && !authors))) continue;
      if (lib) { if (!taken.has(k)) taken.set(k, new Set()); names.forEach(a => taken.get(k).add(a)); fromLibrary++; }
      const n = lib ? volumes : newer(title, authors, volumes);
      if (n > volumes) grown++;
      rows.push([id, title, sound(kana) === sound(title) ? '' : kana, authors, publisher, n, year]);
    }
  }
  const coll2 = new Intl.Collator('ja');
  rows.sort((a, b) => coll2.compare(a[2] || a[1], b[2] || b[1]));
  await writeFile(join(OUT, 'classic-more.json'), JSON.stringify({ keys: ['id', 'title', 'kana', 'authors', 'publisher', 'volumes', 'year'], rows }));
  master.classic_count = classic.rows.length + rows.length;
  console.log(`昔の作品（1〜2巻・まんがぱーくの蔵書）${rows.length}件を classic-more.json に分けました（うち蔵書から ${fromLibrary}件。巻数を蔵書に合わせた作品 ${grown}件）`);
}
const compacted = compactWorks(master);
console.log(`巡回で足した作品 ${compacted}件を短い形にまとめました`);
await writeFile(join(OUT, 'master.json'), JSON.stringify(master) + '\n');
console.log(`作品 ${totalWorks}・巻 ${master.volumes.length}・話 ${master.chapters.length}・アニメのシーズン ${master.anime_seasons.length}`);

// 管理表（ウェブに公開したCSV）を読み、点検して、アプリ用の master.json を作る。
//
// 使い方
//   node scripts/build.mjs                 … 公開CSVを読んで dist/ に書き出す
//   node scripts/build.mjs --from <フォルダ> … 手元のCSV（works.csv など）で試す
//
// エラーが1件でもあれば master.json を作らず、終了コード1で止まる（前日のデータのまま）。
// 結果は dist/check-report.txt にも書く。
import { readdir } from 'node:fs/promises';
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { parseCSV } from './csv.mjs';
import { SPEC, checkAll } from './rules.mjs';
import { loadCrawls, mergeCrawls, splitCrawledChapters, mergeSameWorks, mergeMemo, mergeHand, compactWorks, borrowColors, sheetSchedules } from './crawl-merge.mjs';
import { toCSV } from './csv.mjs';
import { alignReadings, plainTitle, sameWork } from './readings.mjs';
import { labelTags } from './label-tags.mjs';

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
// 「今期のアニメ」の一番下と検索にだけ出す作品（data/quiet-works.txt）
const quiet = new Set((await readFile('data/quiet-works.txt', 'utf8').catch(() => '')).split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#')));
for (const w of master.works) if (quiet.has(w.work_id)) w.quiet = true;
// アプリに載せない作品（data/exclude.txt）
const excluded = new Set((await readFile('data/exclude.txt', 'utf8').catch(() => '')).split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#')));
const handList = await readFile('data/hand-list.csv', 'utf8').then(t => parseCSV(t).slice(1).filter(r => !excluded.has((Array.isArray(r) ? r[0] : r.title || '').trim())), () => []);
mergeHand(master, handList, { fromList: true }).forEach(l => console.log('作品リスト：' + l));
await writeFile(join(OUT, 'memo-status.csv'), toCSV(memoRows));
console.log(`URLメモ：${memoRows.length - 1}行の結果を書きました`);
// 作品名に読みがなが付いている作品は、読みがなのない同じ作品があれば、その名前にそろえる（そろえたあと、下とこの先で1つにまとめる）
const sources = {}; // 昔の作品などの元データ（名前をそろえたもの）。この先は、ファイルを読み直さずにこれを使う
for (const f of ['classic', 'classic-more', 'classic-adult', 'mangapark', 'wikidata', 'classic-mag']) sources[f] = await readFile(`data/${f}.json`, 'utf8').then(t => JSON.parse(t), () => ({ keys: [], rows: [] }));
// 国立国会図書館の単行本（月ごとのファイル）。作品IDは作品名と作者から作るので、そろえる前の作品名（r.was）も控えておく
const ndlMonths = [];
for (const f of (await readdir('data/ndl').catch(() => [])).filter(f => /^\d{4}-\d{2}\.json$/.test(f)).sort()) ndlMonths.push([f, JSON.parse(await readFile(join('data/ndl', f), 'utf8'))]);
const aligned = alignReadings([
  ...master.works.map(w => ({ title: w.title, authors: (w.authors || []).map(a => a.name), rename: (title) => { w.title = title; } })),
  ...Object.values(sources).flatMap(d => d.rows).map(r => ({ title: r[1], authors: (r[3] || '').split('、'), rename: (title) => { r[1] = title; } })),
  ...ndlMonths.flatMap(([, d]) => d.rows).map(r => ({ title: r[0], authors: (r[2] || '').split('、'), rename: (title) => { r.was = r[0]; r[0] = title; } })),
]);
{ const n = mergeSameWorks(master, new Set(aligned.keys())); if (n) console.log(`同じ作品（作品名も作者も同じ）${n}件を、1つにまとめました`); }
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
// 字のゆれ（旧字・異体字）は同じ字として比べる：山岸涼子／山岸凉子、高橋／髙橋、渡辺／渡邊 など
const VARIANT = { 凉: '涼', 髙: '高', 﨑: '崎', 嵜: '崎', 邊: '辺', 邉: '辺', 澤: '沢', 齋: '斎', 齊: '斎', 斉: '斎', 廣: '広', 濱: '浜', 嶋: '島', 嶌: '島', 國: '国', 眞: '真', 惠: '恵', 櫻: '桜', 龍: '竜', 德: '徳', 壽: '寿',
  榮: '栄', 澁: '渋', 瀨: '瀬', 萬: '万', 靜: '静', 學: '学', 實: '実', 藏: '蔵', 彌: '弥', 禮: '礼', 條: '条', 豐: '豊', 淺: '浅', 賴: '頼', 𠮷: '吉', 圓: '円', 會: '会', 澤: '沢', 冨: '富', 槇: '槙', 遙: '遥', 曾: '曽', 驒: '騨', 峯: '峰', 舘: '館', 檜: '桧', 藪: '薮', 祕: '秘', 晧: '皓' };
const VARIANT_RE = new RegExp(`[${Object.keys(VARIANT).join('')}]`, 'gu');
const plain = s => (s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '').replace(VARIANT_RE, c => VARIANT[c]);
// 総集編・画集・傑作選など、作品そのものではない本（昔の作品のデータに混ざっているもの）は入れない
const NOT_WORK = /総集編|(?<![漫劇戯怪])画集|COLOR ?WALK|イラスト集|イラストレーションズ|ファンブック|ガイドブック|公式.{0,8}ブック|設定資料|原画集|キャラクターブック|キャラクターズブック|ビジュアルブック|データブック|アートブック|ARTBOOK|ART ?WORKS|パーフェクトブック|完全ガイド|名場面集|塗り絵|ぬりえ|ポストカード|セレクション$|傑作選$|ベストセレクション|[:：]\s*小説$|^英訳・|フィルムコミック|アニメコミック/i;
let notWork = 0;
const taken = new Map();
for (const w of master.works) { if (w.from_list && !aligned.has(plainTitle(w.title))) continue; const k = plain(w.title); if (!taken.has(k)) taken.set(k, new Set()); for (const a of w.authors || []) taken.get(k).add(plain(a.name)); }
// 読みがなをそろえた作品：消えるほうのIDで記録していた人のために、残る作品のID（master.moved）を控える
const sameName = new Map(); // 「作品名/作者」→ 残る作品 { id, row }
const nameKeys = (title, authors) => authors.map(a => `${plain(title)}/${plain(a)}`);
const keepOne = (title, authors, one) => { if (aligned.has(plainTitle(title))) for (const k of nameKeys(title, authors)) if (!sameName.has(k)) sameName.set(k, one); };
const movedTo = (title, authors, id, volumes = 0) => {
  if (!aligned.has(plainTitle(title))) return;
  const one = nameKeys(title, authors).map(k => sameName.get(k)).find(Boolean);
  if (!one || one.id === id) return;
  (master.moved ||= {})[id] = one.id;
  if (one.row && volumes > one.row[one.vol]) one.row[one.vol] = volumes; // 巻数は、多いほうに合わせる
  if (one.web) addBook(one.web, volumes);
};
// Web連載の作品に、まとめた単行本の巻数・出版社・始まった年を足す（アプリは、話の一覧と巻の一覧の両方を出す）
const addBook = (w, volumes, publisher, year) => {
  if (volumes > (w.vols || 0)) w.vols = Number(volumes);
  if (publisher && !w.book_publisher) w.book_publisher = publisher;
  if (year && (!w.year || year < w.year)) w.year = year;
};
for (const w of master.works) keepOne(w.title, (w.authors || []).map(a => a.name), { id: w.work_id, web: w.from_crawl || w.from_memo ? w : null });
// 書き写したリストの作品（Web連載）と同じ単行本の作品：Web連載のほうへまとめる。まとめたら true
const listByTitle = new Map();
for (const w of master.works) if (w.from_list) { const k = plain(w.title); listByTitle.set(k, [...(listByTitle.get(k) || []), w]); }
let intoWeb = 0;
function toWeb(prefix, r) {
  const names = (r[3] || '').split('、').filter(Boolean);
  const w = (listByTitle.get(plain(r[1])) || []).find(x => sameWork((x.authors || []).map(a => a.name), names, plain));
  if (!w) return false;
  (master.moved ||= {})[prefix + r[0]] = w.work_id;
  addBook(w, r[6], r[4], r[7]);
  if (!w.title_kana && r[2] && plain(r[2]) !== plain(w.title)) w.title_kana = r[2];
  const own = labelTags(r[5]);
  if (own.length) w.tags = [...new Set([...(w.tags || []), ...own])];
  // 作者の書かれていないデータなどが、この作品名でもう一度足されないように
  const k = plain(r[1]);
  if (!taken.has(k)) taken.set(k, new Set());
  names.forEach(a => taken.get(k).add(plain(a)));
  intoWeb++;
  return true;
}
const classic = sources.classic;
const allClassicRows = classic.rows;
{ const n = classic.rows.length; classic.rows = classic.rows.filter(r => !NOT_WORK.test(r[1].normalize('NFKC'))); notWork += n - classic.rows.length; }
// 管理表の作品（巡回・手入力でないもの）に置きかわる昔の作品：前のID（m-…・m2-…・m3-…）で記録していた人のために、引っ越し先を残す。
// あわせて巻数を覚えておき、管理表に巻が1つもない単行本の作品の、巻の一覧（仮）に使う
const sheetByTitle = new Map();
for (const w of master.works) if (!w.from_crawl && !w.from_memo) { const k = plain(w.title); if (!sheetByTitle.has(k)) sheetByTitle.set(k, []); sheetByTitle.get(k).push(w); }
const sheetVolumes = new Map(); // 作品ID → 分かっている巻数
function toSheet(prefix, r) {
  const names = (r[3] || '').split('、').map(plain).filter(Boolean);
  const w = (sheetByTitle.get(plain(r[1])) || []).find(x => !names.length || (x.authors || []).some(a => names.includes(plain(a.name))));
  if (!w) return;
  (master.moved ||= {})[prefix + r[0]] = w.work_id;
  sheetVolumes.set(w.work_id, Math.max(sheetVolumes.get(w.work_id) || 0, Number(r[6]) || 0));
}
classic.rows.forEach(r => toSheet('m-', r));
classic.rows = classic.rows.filter(r => {
  if (toWeb('m-', r)) return false;
  const t = taken.get(plain(r[1])), names = r[3].split('、');
  const again = nameKeys(r[1], names).some(k => sameName.get(k)?.row); // 名前をそろえて、このファイルの中で重なったもの
  if (again || (t && names.some(a => t.has(plain(a))))) { movedTo(r[1], names, 'm-' + r[0], r[6]); return false; }
  keepOne(r[1], names, { id: 'm-' + r[0], row: r, vol: 6 });
  return true;
});
// 除いた作品の読みがなは、巡回の作品に移す（「ワンピース」で ONE PIECE が見つかるように）
const kanaOf = new Map(allClassicRows.map(r => [plain(r[1]), r]));
for (const w of master.works) {
  const r = !w.title_kana && kanaOf.get(plain(w.title));
  if (r && r[2] && plain(r[2]) !== plain(w.title) && (w.authors || []).some(a => r[3].split('、').map(plain).includes(plain(a.name)))) w.title_kana = r[2];
}
await writeFile(join(OUT, 'classic.json'), JSON.stringify(classic));
console.log(`昔の作品 ${classic.rows.length}件を classic.json に分けました`);
// あとから読むファイル（classic-more.json）：1〜2巻や小さな出版社の作品（data/classic-more.json）、立川まんがぱーくの蔵書にだけある作品（data/mangapark.json）、
// Wikidata にだけある作品（data/wikidata.json）、雑誌に載った作品（data/classic-mag.json）。
// 管理表・巡回・上の classic.json と、作品名も作者も同じものは除く。どのファイルも、消せば丸ごと外れる
{
  const readRows = (f) => sources[f.match(/([\w-]+)\.json$/)[1]].rows;
  for (const r of classic.rows) { const k = plain(r[1]); if (!taken.has(k)) taken.set(k, new Set()); for (const a of r[3].split('、')) taken.get(k).add(plain(a)); }
  // 読みがなが作品名と同じ（かなの違いだけ）なら省く。検索は、ひらがな・カタカナを同じに扱う
  const sound = s => plain(s).replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
  // 蔵書検索のほうが巻数の多い作品は、巻数をそちらに合わせる（上の2つのデータは2022年ごろまでのため）
  const libRows = await readRows('data/mangapark.json');
  const libVols = new Map();
  for (const r of libRows) for (const a of r[3].split('、')) libVols.set(`${plain(r[1])}/${plain(a)}`, r[6]);
  // 国立国会図書館の単行本（data/ndl/月.json。2022年〜）：作品ごとに、巻数のいちばん大きい数と、最初に出た年をまとめる
  const ndl = new Map();
  for (const [f, d] of ndlMonths) {
    for (const r of d.rows) {
      const [title, kana, authors, publisher, label, max, books, adult] = r;
      if (!authors || /(?<!映)画集|イラスト(?!レーター)|ガイドブック|ファンブック|公式|アンソロジー|設定資料|原画|塗り絵|ぬりえ|カレンダー|^〈?小説(?!家)|ノベライズ/.test(title + label)) continue;
      const k = `${plain(title)}/${plain(authors.split('、')[0])}`;
      const w = ndl.get(k) || ndl.set(k, { title, kana, authors, publisher, max: 0, books: 0, year: Number(f.slice(0, 4)) }).get(k);
      w.max = Math.max(w.max, max); w.books += books; if (adult) w.adult = true; // adult は、国立国会図書館のデータにある「成年コミック」の印
      if (r.was) (w.was ||= new Set()).add(`${plain(r.was)}/${plain(authors.split('、')[0])}`);
    }
  }
  for (const w of ndl.values()) for (const a of w.authors.split('、')) libVols.set(`${plain(w.title)}/${plain(a)}`, Math.max(libVols.get(`${plain(w.title)}/${plain(a)}`) || 0, w.max));
  const hash = s => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return (h >>> 0).toString(16).padStart(8, '0'); };
  // 足すのは、成人向けが中心の出版社と、成人向けらしい作品名を除いたものだけ（巻数を合わせるのには、全部を使う）
  const ADULT_PUB = /フランス書院|コアマガジン|茜新社|ワニマガジン|三和出版|一水社|松文館|ヒット出版|富士美出版|久保書店|エンジェル出版|ティーアイネット|キルタイム|ジーウォーク|メディアックス|文苑堂|ジーオーティー|クロエ出版|三交社|大洋図書|竹書房バンブー|ジュネット|オークラ出版|海王社|ブライト出版|リブレ|ふゅーじょんぷろだくと|プランタン出版|ハーパーコリンズ|メディアソフト|笠倉出版|心交社|秋水社|彗星社|シーモア|Jパブリッシング/;
  const ADULT_TITLE = /R-?18|18禁|セックス|SEX|エッチ|えっち|Hな|エロ|性癖|性欲|性奴|淫|絶頂|発情|媚薬|官能|ポルノ|孕|寝取|痴漢|痴女|風俗|おっぱい|巨乳|爆乳|乳首|童貞|レイプ|凌辱|陵辱|調教|人妻|ラブホ|快楽|愛撫|溺愛|執着|オメガ|抱かれ|イかせ|喘|蜜|艶|乱れ|ハーレム|うなじ|鳴いて/i;
  const isAdult = (w) => w.adult || ADULT_PUB.test(w.publisher) || ADULT_TITLE.test(w.title.normalize('NFKC'));
  const ndlAdult = [...ndl.entries()].filter(([, w]) => isAdult(w)).map(([k, w]) => ['N' + hash(k), w.title, w.kana, w.authors, w.publisher, '', w.max || w.books, w.max > w.books ? 0 : w.year]);
  const ndlRows = [...ndl.entries()].filter(([, w]) => !isAdult(w)).map(([k, w]) => ['N' + hash(k), w.title, w.kana, w.authors, w.publisher, '', w.max || w.books, w.max > w.books ? 0 : w.year]);
  const newer = (title, authors, n) => Math.max(n, ...authors.split('、').map(a => libVols.get(`${plain(title)}/${plain(a)}`) || 0));
  // Wikidata のジャンル（成分）・始まった年・読みを、同じ作品（作品名が同じで、作者が分かるときは作者も1人は同じ）に付ける
  const wikiRows = await readRows('data/wikidata.json');
  const wiki = new Map();
  for (const r of wikiRows) { const k = plain(r[1]); if (!wiki.has(k)) wiki.set(k, []); wiki.get(k).push({ names: r[3] ? r[3].split('、').map(plain) : [], kana: r[2], year: r[7], tags: r[8] ? r[8].split(' ') : [], mag: r[9] || '' }); }
  const wikiOf = (title, names) => (wiki.get(plain(title)) || []).find(x => !x.names.length || !names.length || x.names.some(n => names.includes(n)));
  let tagged = 0;
  for (const w of master.works) {
    const x = wikiOf(w.title, (w.authors || []).map(a => plain(a.name)));
    if (x?.tags.length) { w.tags = [...new Set([...(w.tags || []), ...x.tags])]; tagged++; }
  }
  let grown = 0, withMag = 0;
  // レーベル・掲載誌から分かる成分（label-tags.mjs）
  let byLabel = 0;
  const describe = (label, x) => {
    const own = labelTags(label, x?.mag);
    if (own.length) byLabel++;
    return [...new Set([...(x?.tags || []), ...own])].join(' ');
  };
  classic.keys.push('tags', 'mag');
  for (const r of classic.rows) {
    const n = newer(r[1], r[3], r[6]); if (n > r[6]) { r[6] = n; grown++; }
    const x = wikiOf(r[1], r[3].split('、').map(plain));
    if (x && !r[7] && x.year) r[7] = x.year;
    if (x?.tags.length) tagged++;
    r[8] = describe(r[5], x);
    r[9] = x?.mag || ''; if (r[9]) withMag++;
  }
  const rows = [], rest = []; // rest：蔵書・Wikidata・雑誌掲載（もう1つ別のファイルにして、少しずつ読む）
  const byNdl = new Map(); // 国立国会図書館のデータで足した作品名 → [{ id, 作者 }]。前からあったデータの作品と重なったら、前のIDをこちらへ移す
  const onlyNdl = new Set(); // そのうち、ほかのデータにはなかった作品名
  const added = { madb: 0, ndl: 0, lib: 0, wiki: 0, mag: 0 };
  for (const [file, kind] of [['data/classic-more.json', 'madb'], [null, 'ndl'], ['data/mangapark.json', 'lib'], ['data/wikidata.json', 'wiki'], ['data/classic-mag.json', 'mag']]) {
    for (const r of file ? await readRows(file) : ndlRows) {
      const [id, title, kana, authors, publisher, label, volumes, year] = r;
      if (excluded.has(title)) continue;
      if (NOT_WORK.test(title.normalize('NFKC'))) { notWork++; continue; }
      toSheet('m2-', r);
      const known = taken.has(plain(title));
      if (toWeb('m2-', r)) { if (kind === 'ndl' && !known) onlyNdl.add(plain(title)); continue; }
      const k = plain(title), t = taken.get(k), names = authors ? authors.split('、').map(plain) : [];
      // すでにある作品：作者が1人でも同じ。作者が分からないとき（Wikidataの一部・蔵書の一部）は、作品名が同じだけで「ある」とみなす
      if (t && (names.some(a => t.has(a)) || !names.length || (kind !== 'madb' && !t.size) || (kind === 'wiki' && !onlyNdl.has(k)))) {
        if (authors) movedTo(title, authors.split('、'), 'm2-' + id, volumes);
        const to = kind !== 'ndl' && (byNdl.get(k) || []).find(o => !names.length || o.names.some(n => names.includes(n)));
        if (to && !master.moved?.['m2-' + id]) (master.moved ||= {})['m2-' + id] = to.id;
        continue;
      } // Wikidata は補いなので、同じ作品名があれば足さない
      if (kind === 'ndl' && !t) onlyNdl.add(k);
      if (kind === 'ndl') byNdl.set(k, [...(byNdl.get(k) || []), { id: 'm2-' + id, names }]);
      if (!taken.has(k)) taken.set(k, new Set());
      names.forEach(a => taken.get(k).add(a)); // あとのデータが、同じ作品をもう一度足さないように
      const x = kind === 'wiki' ? { kana: '', year: 0, tags: r[8] ? r[8].split(' ') : [], mag: r[9] || '' } : wikiOf(title, names);
      const n = kind === 'madb' || kind === 'ndl' ? newer(title, authors, volumes) : volumes;
      if (n > volumes) grown++;
      const kn = kana || x?.kana || '';
      if (x?.tags.length && kind !== 'wiki') tagged++;
      const tags = describe(label, x);
      const row = [id, title, sound(kn) === sound(title) ? '' : kn, authors, publisher, n, year || x?.year || 0, tags, x?.mag || ''];
      (kind === 'madb' ? rows : rest).push(row);
      if (authors) keepOne(title, authors.split('、'), { id: 'm2-' + id, row, vol: 5 });
      if (x?.mag) withMag++;
      added[kind]++;
    }
  }
  for (const w of ndl.values()) for (const k of w.was || []) movedTo(w.title, w.authors.split('、'), (isAdult(w) ? 'm3-N' : 'm2-N') + hash(k));
  const coll2 = new Intl.Collator('ja');
  // BL・TL・成人向け（data/classic-adult.json と、国会図書館の同じ分）：設定で「表示する」を選んだ人だけが読むファイルへ
  const adult = [];
  for (const r of [...await readRows('data/classic-adult.json'), ...ndlAdult]) {
    const [id, title, kana, authors, publisher, , volumes, year] = r;
    if (NOT_WORK.test(title.normalize('NFKC'))) { notWork++; continue; }
    toSheet('m3-', r);
    if (toWeb('m3-', r)) continue;
    const k = plain(title), t = taken.get(k), names = authors ? authors.split('、').map(plain) : [];
    if (t && (names.some(a => t.has(a)) || !names.length)) { if (authors) movedTo(title, authors.split('、'), 'm3-' + id, volumes); continue; }
    if (!taken.has(k)) taken.set(k, new Set());
    names.forEach(a => taken.get(k).add(a));
    const row = [id, title, sound(kana) === sound(title) ? '' : kana, authors, publisher, volumes, year, '', ''];
    adult.push(row);
    if (authors) keepOne(title, authors.split('、'), { id: 'm3-' + id, row, vol: 5 });
  }
  // 管理表に巻がまだない単行本の作品は、昔の作品のデータの巻数だけ「1巻〜」を仮で並べる（管理表に巻を入れれば、そちらになる）
  const hasVolumes = new Set(master.volumes.map(v => v.work_id));
  let filled = 0;
  for (const [id, n] of sheetVolumes) {
    const w = master.works.find(x => x.work_id === id);
    if (!n || !w || w.format !== '単行本' || hasVolumes.has(id)) continue;
    for (let i = 1; i <= n; i++) master.volumes.push({ volume_id: `${id}-v${String(i).padStart(2, '0')}`, work_id: id, number: i, label: null, isbn: null, release_date: null, release_month: null, chapters_complete: false, provisional: true });
    filled++;
  }
  if (intoWeb) console.log(`単行本の作品 ${intoWeb}件を、同じ名前・同じ作者のWeb連載にまとめました`);
  if (filled) console.log(`管理表に巻がない作品 ${filled}件に、分かっている巻数だけ巻を並べました`);
  // 外した読みがなでも探せるように、残した作品の読みに入っていなければ足す
  const withKana = (title, kana, authors) => {
    const hit = aligned.get(plainTitle(title));
    if (!hit) return kana;
    const names = authors.map(plainTitle); // 同じ名前の、ほかの作者の作品には足さない
    const more = [...new Set(hit.filter(x => x.names.some(n => names.includes(n))).map(x => x.reading))].filter(x => !sound(kana).includes(sound(x)));
    return more.length ? [kana || title, ...more].join(' ') : kana; // 読みは並び順にも使うので、ないときは作品名を先に置く
  };
  for (const w of master.works) w.title_kana = withKana(w.title, w.title_kana || '', (w.authors || []).map(a => a.name));
  for (const l of [classic.rows, rows, rest, adult]) for (const r of l) r[2] = withKana(r[1], r[2] || '', (r[3] || '').split('、'));
  if (aligned.size) console.log(`読みがな付きの作品名 ${aligned.size}件を、読みがなのない同じ作品にそろえました`);
  const keys = ['id', 'title', 'kana', 'authors', 'publisher', 'volumes', 'year', 'tags', 'mag'];
  // 作者名のゆれをまとめる：字のゆれだけが違う名前は、1つの書き方にそろえる（作者のページが2つに分かれないように）
  // そろえる先：巡回・管理表の作品に出てくる書き方。なければ、いちばん多く使われている書き方
  const spell = new Map();
  const count = (name, n) => { const k = plain(name); if (!k) return; const m = spell.get(k) || spell.set(k, new Map()).get(k); m.set(name, (m.get(name) || 0) + n); };
  for (const w of master.works) for (const a of w.authors || []) count(a.name, 100000);
  for (const l of [classic.rows, rows, rest, adult]) for (const row of l) for (const a of (row[3] || '').split('、')) count(a, 1);
  const best = new Map([...spell].filter(([, m]) => m.size > 1).map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1])[0][0]]));
  let respelled = 0;
  for (const l of [classic.rows, rows, rest, adult]) for (const row of l) {
    if (!row[3]) continue;
    const next = [...new Set(row[3].split('、').map(a => best.get(plain(a)) || a))].join('、');
    if (next !== row[3]) { row[3] = next; respelled++; }
  }
  console.log(`作者名の書き方をそろえた作品 ${respelled}件（ゆれのあった作者 ${best.size}人）・総集編や画集などを除いた数 ${notWork}件・掲載誌の分かる作品 ${withMag}件`);
  await writeFile(join(OUT, 'classic.json'), JSON.stringify(classic));
  adult.sort((a, b) => (a[2] || a[1]).localeCompare(b[2] || b[1], 'ja'));
  await writeFile(join(OUT, 'classic-adult.json'), JSON.stringify({ keys, rows: adult }));
  master.adult_count = adult.length;
  console.log(`BL・TL・成人向け ${adult.length}件を classic-adult.json に分けました（設定で選んだ人だけが読む）`);
  for (const l of [rows, rest]) l.sort((a, b) => coll2.compare(a[2] || a[1], b[2] || b[1]));
  await writeFile(join(OUT, 'classic-more.json'), JSON.stringify({ keys, rows }));
  await writeFile(join(OUT, 'classic-rest.json'), JSON.stringify({ keys, rows: rest }));
  master.classic_count = classic.rows.length + rows.length + rest.length;
  console.log(`昔の作品（あとから読む分）${rows.length + rest.length}件を classic-more.json・classic-rest.json に分けました（1〜2巻・小さな出版社 ${added.madb}／国会図書館 ${added.ndl}／蔵書 ${added.lib}／Wikidata ${added.wiki}／雑誌掲載 ${added.mag}）`);
  console.log(`巻数を蔵書に合わせた作品 ${grown}件・Wikidataのジャンルを付けた作品 ${tagged}件・レーベルから成分を付けた作品 ${byLabel}件`);
}
// ---- まだ入っていないものの一覧（dist/gaps.csv）。管理表の「まだ入っていないもの」タブが読む ----
// 手で調べるための目印。データを作るたびに作り直すので、いつも今の状態になる
{
  const rows = [['種類', '名前', 'URL', 'いまの状態', '足りないもの', '手で調べるときの見方', '手入力']];
  // 1. 読みとりを断っているサイト（管理表「手で入れるサイト」タブ。済のチェックもそのまま出す）
  for (const [done, name, url, schedule, reason] of await optionalTab(14)) {
    if (!name || /手入力は不要/.test(reason || '')) continue;
    rows.push(['読みとりを断っているサイト', name, url || '', [reason, schedule && `更新 ${schedule}`].filter(Boolean).join('・'), '新連載・読切・完結（前にもらったリストの作品は登録済み）', 'サイトを見て、新しい作品を「手入力」タブに足す', done === 'TRUE' ? '済' : '']);
  }
  // 2. 巡回が止まっている・失敗しているサイト
  const day = 864e5, nowMs = Date.now();
  for (const c of crawls) {
    const at = c.last_run?.at, old = at ? Math.floor((nowMs - Date.parse(at)) / day) : null;
    if (c.last_run?.error || c.last_run?.failed > 0 || old === null || old >= 3) rows.push(['巡回が止まっている・失敗しているサイト', c.site?.name || '', c.site?.url || '', old === null ? '一度も読めていない' : `最後に読めたのは${old}日前${c.last_run?.failed ? `・失敗 ${c.last_run.failed}件` : ''}`, 'その間の新連載・更新', '数日たっても直らなければ、Claudeに「巡回が止まっている」と伝える', '']);
  }
  // 3. 国立国会図書館：月ごとに、読めなかった冊数（主な出版社以外）と、まだ読んでいない月
  const months = new Map();
  for (const f of (await readdir('data/ndl').catch(() => [])).filter(f => /^\d{4}-\d{2}\.json$/.test(f))) { const d = JSON.parse(await readFile(join('data/ndl', f), 'utf8')); months.set(d.month, d); }
  const thisMonth = new Date(nowMs + 9 * 3600e3).toISOString().slice(0, 7);
  for (let y = 2022; y <= Number(thisMonth.slice(0, 4)); y++) for (let m = 1; m <= 12; m++) {
    const k = `${y}-${String(m).padStart(2, '0')}`;
    if (k > thisMonth) continue;
    const d = months.get(k), link = `https://ndlsearch.ndl.go.jp/search?cs=bib&ndc=726.1&from-year=${y}&from-month=${m}&to-year=${y}&to-month=${m}`;
    if (!d || d.partial) rows.push(['国会図書館（2022年〜の単行本）', `${y}年${m}月`, link, d ? `一部だけ（${d.read}冊）` : 'まだ読んでいない', 'この月に出た単行本の新しい作品・巻数', 'リンク先で見て、気になる作品を「手入力」タブに足す', '']);
    else if (d.total - d.read > 30) rows.push(['国会図書館（2022年〜の単行本）', `${y}年${m}月`, link, `${d.total}冊のうち ${d.read}冊を読んだ`, `残り ${d.total - d.read}冊（主な出版社50社以外の本）`, 'リンク先で出版社を見て、気になる作品を「手入力」タブに足す', '']);
  }
  // 4. 仕組みとして入らないもの（data/gaps-notes.csv に手で書いた一覧）
  for (const r of parseCSV(await readFile('data/gaps-notes.csv', 'utf8').catch(() => '')).slice(1)) if (r[0]) rows.push([...r.slice(0, 6), '']);
  // 5. 数で見る：作者が空の作品（サイトごと）
  const noAuthor = new Map();
  for (const w of master.works) if (!(w.authors || []).length && w.site_id) noAuthor.set(w.site_id, (noAuthor.get(w.site_id) || 0) + 1);
  const siteName = new Map(master.sites.map(x => [x.site_id, x]));
  for (const [id, n] of [...noAuthor].sort((a, b) => b[1] - a[1]).slice(0, 15)) rows.push(['作者が空の作品', siteName.get(id)?.name || id, siteName.get(id)?.url || '', `${n}作品`, '作者名', '「手入力」タブに作品名・作者を書くと補える', '']);
  await writeFile(join(OUT, 'gaps.csv'), toCSV(rows));
  console.log(`まだ入っていないものの一覧：${rows.length - 1}行を書きました`);
}
const compacted = compactWorks(master);
console.log(`巡回で足した作品 ${compacted}件を短い形にまとめました`);
// いちばん新しい巡回の日時（設定の画面に出す）
{
  let at = '';
  for (const f of (await readdir('data/crawl').catch(() => [])).filter(f => f.endsWith('.json'))) {
    const t = JSON.parse(await readFile(join('data/crawl', f), 'utf8')).last_run?.at || '';
    if (t > at) at = t;
  }
  if (at) master.crawled_at = at;
  const months = (await readdir('data/ndl').catch(() => [])).filter(f => /^\d{4}-\d{2}\.json$/.test(f)).sort().filter(f => f.slice(0, 7) <= new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7)); // 発売前の本の月は、日付としては出さない
  if (months.length) master.books_until = months[months.length - 1].slice(0, 7);
  // 昔の作品のファイルの「中身の印」。中身が変わらないかぎり、アプリは端末に残した分を使い、取り直さない
  const { createHash } = await import('node:crypto');
  master.files = {};
  for (const f of ['classic.json', 'classic-more.json', 'classic-rest.json', 'classic-adult.json']) {
    master.files[f] = createHash('sha1').update(await readFile(join(OUT, f))).digest('hex').slice(0, 12);
  }
}
await writeFile(join(OUT, 'master.json'), JSON.stringify(master) + '\n');
console.log(`作品 ${totalWorks}・巻 ${master.volumes.length}・話 ${master.chapters.length}・アニメのシーズン ${master.anime_seasons.length}`);

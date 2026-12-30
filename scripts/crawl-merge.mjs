// 巡回の結果（data/crawl/*.json）を、管理表から作ったアプリ用データに足す。
// 決まり
//   - 管理表が優先。管理表の作品と同じ作品（URLか作品名が一致）なら、管理表に話が1件もないときだけ巡回の話を足す。
//   - 管理表にない連載は「Web連載」の作品として足す（確認済み扱い。公式サイトの表示をそのまま使うため）。
//   - 1話目の公開日が30日以内の連載は「新連載」として新着に出す。
//   - 読切は読切として出す。話のない項目（コインレンタルの案内など）は足さない。
import { readdir, readFile } from 'node:fs/promises';

const NEW_DAYS = 30;
const SKIP_TITLE = /コインレンタル|グリーティングカード/;
// 宣伝の回（「1巻コミックPR」など）は話として数えない
const SKIP_CHAPTER = /PR$|PR[＆&]|コミックPR|お知らせ|告知/;
const SHOT = /読切|読み切り/;
const norm = s => (s || '').normalize('NFKC').replace(/[\s　・、。！!？?「」『』（）()【】~〜\-－]/g, '').toLowerCase();
const isoDate = d => d ? d.replace(/\//g, '-') : null;

// 1話目とみなす話の名前（「第1話」「#01」「プロローグ」など）
const FIRST = /^(第?\s*[0０]*[01０１一壱]\s*(話|回|幕|章|夜|$|[-‐（(\s:：])|[#＃♯][0０]*[01０１](\D|$)|プロローグ|序章|序|(chapter|episode|ep\.?|look|act|step|page|file|case|lesson|scene|vol\.?)[\s.\-]*[0０]*[01０１](\D|$)|(話|其の|その)[一壱1１])/i;
const jstDay = d => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
const WD = ['日', '月', '火', '水', '木', '金', '土'];
// 更新日の書かれていない作品は、最近の更新日の間隔から推定する（毎週・隔週・毎月。ばらばらなら空のまま）
export function guessSchedule(dates, today) {
  const ds = [...new Set(dates.filter(d => d && d <= today))].sort().slice(-7);
  if (ds.length < 3 || (Date.parse(today) - Date.parse(ds.at(-1))) / 864e5 > 75) return '';
  const gaps = ds.slice(1).map((d, i) => (Date.parse(d) - Date.parse(ds[i])) / 864e5).sort((a, b) => a - b);
  const mid = gaps[Math.floor(gaps.length / 2)];
  const wd = WD[new Date(ds.at(-1)).getUTCDay()];
  const sameDay = ds.filter(d => WD[new Date(d).getUTCDay()] === wd).length >= ds.length * 0.6;
  if (mid >= 6 && mid <= 8 && sameDay) return `毎週${wd}曜（推定）`;
  if (mid >= 13 && mid <= 15 && sameDay) return `隔週${wd}曜（推定）`;
  if (mid >= 26 && mid <= 36) return `毎月${Number(ds.at(-1).slice(8, 10))}日前後（推定）`;
  return '';
}
// サイトに出ている次回更新日（[月, 日]）を 2026-12-28 の形に
const nextIso = (n, today) => {
  if (!Array.isArray(n)) return '';
  const make = y => `${y}-${String(n[0]).padStart(2, '0')}-${String(n[1]).padStart(2, '0')}`;
  const y = Number(today.slice(0, 4)), d = make(y);
  return d >= today ? d : (Date.parse(today) - Date.parse(d)) / 864e5 > 180 ? make(y + 1) : '';
};
// 雑誌の発売日（管理表の単行本の作品用）。前後することがあるので目安
const MAGAZINE = {
  '週刊少年ジャンプ': '毎週月曜', '週刊少年マガジン': '毎週水曜', '週刊少年サンデー': '毎週水曜', '週刊少年チャンピオン': '毎週木曜', '週刊ヤングジャンプ': '毎週木曜', 'ビッグコミックスピリッツ': '毎週月曜',
  'ジャンプSQ.': '毎月4日前後', 'ウルトラジャンプ': '毎月19日前後', '月刊flowers': '毎月28日前後', '月刊コミックフラッパー': '毎月5日前後', '月刊コミックアライブ': '毎月27日前後', '月刊少年エース': '毎月26日前後', '月刊少年シリウス': '毎月26日前後', 'Vジャンプ': '毎月21日前後', 'ヤングキングアワーズ': '毎月30日前後',
};
export function sheetSchedules(master) {
  for (const w of master.works) if (!w.from_crawl && !w.schedule) w.schedule = MAGAZINE[w.magazine] || '';
}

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
  const today = jstDay(now), cut = jstDay(new Date(now - NEW_DAYS * 864e5));
  const byTitle = new Map(master.works.map(w => [norm(w.title), w]));
  // 作品名が同じでも、作者が1人も重ならないなら別の作品（「ブレス」など）。作者がどちらかで分からないときは同じとみなす
  const nameKey = s => (s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
  const sameAuthor = (w, names) => {
    const a = (w.authors || []).map(x => nameKey(x.name)).filter(Boolean), b = (names || []).map(nameKey).filter(Boolean);
    return !a.length || !b.length || a.some(x => b.some(y => x.includes(y) || y.includes(x)));
  };
  const chapterCount = new Map();
  for (const c of master.chapters) chapterCount.set(c.work_id, (chapterCount.get(c.work_id) || 0) + 1);
  const urlOwner = (site, id) => master.works.find(w =>
    [w.source_url, ...(w.read_at || []).map(r => r.url)].some(u => u && u.includes(`${site.host}/manga/${id}/`)));

  const shotIds = new Set(); // ガンガンONLINEで読切と分かった作品（下の foldSameShots で使う）
  const readable = t => (t.chapters || []).filter(c => !SKIP_CHAPTER.test(c.label) && !SKIP_CHAPTER.test(c.subtitle || ''));
  const shotOnly = (t, chs) => chs.length > 0 && chs.length <= 2 && !(t.total > chs.length) && chs.every(c => SHOT.test(`${c.label} ${c.subtitle || ''}`));
  const serialKeys = new Set();
  for (const { site, titles } of crawls) for (const t of Object.values(titles)) {
    if (t.kind !== '連載' || !t.title || (site.site_id === 'kadocomi' && t.status !== 'ongoing')) continue;
    const chs = readable(t);
    if ((chs.length || t.generic || t.ended) && !shotOnly(t, chs)) for (const a of t.authors || []) serialKeys.add(`${norm(t.title)}|${norm(a)}`);
  }

  for (const crawl of crawls) {
    const site = crawl.site;
    if (!master.sites.some(s => s.site_id === site.site_id)) master.sites.push({ site_id: site.site_id, name: site.name, url: site.url, publisher: site.publisher || '' });
    let added = 0, merged = 0, shots = 0, cands = 0;
    // サイトマップから読んだサイトは、同じ作品の別の巻のページが並ぶことがある。作品名が同じものは1つにまとめる
    const seenTitles = new Set();
    for (const [id, t] of Object.entries(crawl.titles)) {
      const chs = readable(t);
      // 話の一覧がない作品は載せない。ただしサイトマップから読んだサイト（generic）は、話がなくても作品として載せる
      if (t.title === '（読み取り待ち）') continue;
      if ((!chs.length && !t.generic && t.kind !== '読切' && !t.ended) || !t.title || SKIP_TITLE.test(t.title)) continue;
      // カドコミは作品数が非常に多いので、いまは連載中の作品だけ載せる（完結作品はデータが軽くなる仕組みができてから）
      // 読切には連載の状態が付かない（unknown）ので、この決まりの対象にしない
      if (site.site_id === 'kadocomi' && t.status !== 'ongoing' && t.kind !== '読切') continue;
      if (t.kind === '対象外') continue;
      // 成人向け（R18）と示された作品は載せない。カドコミの「adult」は大人向け（青年向けなど）で、成人向けではないので載せる
      if (t.rating && /r-?18|adult_only|x_rated/i.test(t.rating)) continue;
      // 日本語以外の版（「English Ver.」など）は、元の作品と重なるので載せない
      if (t.language && t.language !== 'ja') continue;
      if (t.generic) { const k = norm(t.title); if (seenTitles.has(k)) continue; seenTitles.add(k); }
      const wid = `${site.site_id === 'manga-one' ? 'mo' : site.site_id}-${id}`;
      const author = (t.authors || []).join('、');
      // いくつもの読切が並ぶページ（「読切FES」など）は、中の1作ずつを読切として出す
      if (t.collection) {
        for (const c of chs) { master.oneshots.push({ oneshot_id: `${wid}-${c.cid}`, title: c.label, site_id: site.site_id, url: `${t.url}/chapter/${c.cid}`, author: (c.authors || []).join('、'), published_at: isoDate(c.date) || '', award_name: null, award_rank: null, cover: null, cover_color: t.colors?.[0] || null, cover_color_bottom: t.colors?.[1] || null }); shots++; }
        continue;
      }
      // サイトが連載の一覧に並べていても、読める話の名前がすべて「読切」なら読切とみなす（一迅プラス・マグコミなど）
      // ただし、同じ作品名・作者の連載がほかにあるときや、管理表にある作品は、これまでどおり1つの作品にまとめる（読切と連載に分かれて2つ並ばないように）
      const labelled = shotOnly(t, chs) && !urlOwner(site, id) && !byTitle.get(norm(t.title)) && !(t.authors || []).some(a => serialKeys.has(`${norm(t.title)}|${norm(a)}`));
      // カドコミは、サイトが「読切」と示している作品なら、前後編などに分かれていても読切とする（ほかのサイトも、話の名前がすべて「読切」なら同じ）
      if (labelled || (t.kind === '読切' && (chs.length <= 2 || site.site_id === 'kadocomi' || chs.every(c => SHOT.test(c.label))))) {
        if (site.site_id === 'gangan-online') shotIds.add(wid);
        master.oneshots.push({ oneshot_id: wid, title: t.title, site_id: site.site_id, url: t.url, author, published_at: isoDate(chs[0]?.date || t.published) || '', award_name: null, award_rank: null, cover: null, cover_color: t.colors?.[0] || null, cover_color_bottom: t.colors?.[1] || null });
        shots++;
        continue;
      }
      const named = byTitle.get(norm(t.title));
      const sheet = urlOwner(site, id) || (named && sameAuthor(named, t.authors) ? named : null);
      const target = sheet ? sheet.work_id : wid;
      const toChapters = () => chs.map((c, i) => ({
        chapter_id: `${wid}-${c.cid || i + 1}`, work_id: target, volume_id: null, sort_order: i + 1,
        label: `${c.label}${c.subtitle ? ' ' + c.subtitle : ''}${c.badge === '先読' ? '（先読）' : ''}`,
        release_date: isoDate(c.date), early: c.badge === '先読', provisional: false, _crawl: true,
      }));
      const nums = chs.filter(c => c.badge !== '先読').map(c => Number((c.label.match(/第(\d+)話/) || [])[1])).filter(n => n > 0);
      const latest = nums.length ? Math.max(...nums) : null;
      const dates = chs.filter(c => c.badge !== '先読').map(c => isoDate(c.date)).filter(Boolean).sort();
      const schedule = (t.schedule === '不定期' ? '' : t.schedule) || guessSchedule(dates.length ? dates : (t.seen_dates || []).map(isoDate), today) || t.schedule || '';
      const next = nextIso(t.next_update, today);
      if (sheet) {
        // 巡回の作品として記録していた人のために、IDの引っ越し先を残す。読めるサイトのリンクも引き継ぐ
        if (wid !== sheet.work_id) (master.moved ||= {})[wid] = sheet.work_id;
        if (t.url && !(sheet.read_at ||= []).some(r => r.url === t.url)) sheet.read_at.push({ label: site.name, url: t.url });
        if (!sheet.schedule && schedule) sheet.schedule = schedule;
        if (!sheet.next && next) sheet.next = next;
        // 読める場所や形式は管理表が決める。話を足すのは、管理表でWeb連載の作品に話が1件もないときだけ
        if (sheet.format === 'Web連載' && !chapterCount.get(sheet.work_id)) { const add = toChapters(); master.chapters.push(...add); chapterCount.set(sheet.work_id, add.length); if (add.length) merged++; }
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
        ...(t.tags?.length ? { tags: t.tags } : {}),
        schedule, next, finished: !!t.unlisted || !!t.ended || t.schedule === '完結' || t.status === 'finished', provisional: false, from_crawl: true,
        site_total: t.total && t.total > chs.length ? t.total : null,
      });
      master.chapters.push(...toChapters());
      added++;
      // 新連載：1話目の公開日が30日以内のもの。見つけた日ではなく公開日で見分ける（前からある作品が一覧に出直しても新連載にしないため）
      // 話の日付が分からないサイトだけは、2回目以降の巡回で初めて見つけた日を使う
      const seen = jstDay(new Date(t.first_seen_at));
      const isFirst = chs.length > 0 && FIRST.test(chs[0].label.trim());
      const first = (isFirst ? isoDate(chs[0].date) : dates[0]) || '';
      const newDate = isFirst && !first ? '' : first ? (first >= cut && (isFirst || !t.baseline) ? first : '') : (!t.baseline && seen >= cut ? seen : '');
      // 話数だけが大きい作品（1話と最新の数話だけ公開し直したもの）は、前からある連載の再掲載なので除く
      const relisted = latest && latest > chs.length + 10;
      if (newDate && !relisted && !t.ended) {
        master.candidates.push({ candidate_id: wid, title: t.title, site_id: site.site_id, url: t.url, author, first_seen_at: newDate, cover: null });
        cands++;
      }
    }
    notes.unshift(`${site.name}：作品を ${added}件足し、管理表の ${merged}件に話を足しました。読切 ${shots}件・新連載 ${cands}件（最終巡回 ${crawl.last_run?.at || '不明'}）`);
  }
  const folded = foldSameShots(master, shotIds);
  if (folded) notes.push(`読切：同じ出版社の別のサイトにもある同じ読切 ${folded}件を、1つにまとめました`);
  return notes;
}

// ガンガンONLINEの読切は、同じ出版社のマンガUP!・pixivコミックの棚にも、同じ作品名・同じ作者で並んでいることが多い。
// マンガUP!は一覧に話が出ず、読切でも「連載」になってしまうので、ガンガンONLINEで読切と分かったものにまとめる（2026-12-30に3作をマンガUP!の画面で見て、読み切りと確認）。
// 話の中身が分かっていて読切ではないもの（連載になった作品）は、まとめない。前の作品IDの記録は、引っ越し先（master.moved）で引き継ぐ
function foldSameShots(master, shotIds) {
  const site = new Map(master.sites.map(x => [x.site_id, x.publisher]));
  const key = (title, author) => `${norm(title)}|${norm((author || '').split('、')[0])}`;
  const main = new Map(master.oneshots.filter(o => shotIds.has(o.oneshot_id) && o.author).map(o => [key(o.title, o.author), o]));
  if (!main.size) return 0;
  const labels = new Map();
  for (const c of master.chapters) { if (!labels.has(c.work_id)) labels.set(c.work_id, []); labels.get(c.work_id).push(c.label); }
  const goneIds = new Set();
  const fold = (id, siteId, title, author, date, color, color2) => {
    const o = main.get(key(title, author));
    if (!o || o.oneshot_id === id || site.get(siteId) !== site.get(o.site_id)) return;
    if (!o.published_at && date) o.published_at = date;
    if (!o.cover_color && color) { o.cover_color = color; o.cover_color_bottom = color2; }
    (master.moved ||= {})[id] = o.oneshot_id; goneIds.add(id);
  };
  for (const w of master.works) if (w.from_crawl && (labels.get(w.work_id) || []).every(l => SHOT.test(l))) {
    fold(w.work_id, w.site_id, w.title, w.authors[0]?.name, master.chapters.find(c => c.work_id === w.work_id)?.release_date, w.cover_color, w.cover_color_bottom);
  }
  for (const o of master.oneshots) if (!shotIds.has(o.oneshot_id)) fold(o.oneshot_id, o.site_id, o.title, o.author, o.published_at, o.cover_color, o.cover_color_bottom);
  master.works = master.works.filter(w => !goneIds.has(w.work_id));
  master.oneshots = master.oneshots.filter(o => !goneIds.has(o.oneshot_id));
  master.chapters = master.chapters.filter(c => !goneIds.has(c.work_id));
  return goneIds.size;
}

// 巡回で足した話を、作品ごとの別ファイルに分ける（master.json を軽くするため）。
// master の作品には ch: { n: 話数, last: 最新話の日付 } だけを残す。アプリは作品詳細を開いたときに読み込む。
// 同じ作品（作品名が同じで、作者が1人でも同じ）が、いくつかのサイトの巡回で別々に見つかったとき、1つにまとめる。
// ・残すのは、話がいちばん多く取れている作品（同じなら先に見つけたほう）。ほかは「読める場所」（also）に足す
// ・まとめられた側の作品IDで記録していた人のために、引っ越し先（master.moved）を残す
// ・いまの新連載の候補になっている作品は、新着の表示がずれないように、まとめない
// ・aligned：読みがなを外して名前をそろえた作品名。この作品だけは、管理表・手入力・書き写したリストの作品も1つにまとめる（管理表の作品があれば、それを残す）
export function mergeSameWorks(master, aligned = new Set()) {
  const plain = s => (s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
  const fresh = new Set((master.candidates || []).map(c => c.candidate_id));
  // 作品名が同じ作品を集めて、その中で、作者が1人でも同じものを1組にする（サイトによって、原作者を書いたり書かなかったりするため）
  const byTitle = new Map();
  for (const w of master.works) {
    if (fresh.has(w.work_id) || (!aligned.has(plain(w.title)) && (!w.from_crawl || !w.site_id || !w.url))) continue;
    const names = new Set((w.authors || []).map(a => plain(a.name)).filter(Boolean));
    if (!names.size) continue;
    const k = plain(w.title);
    if (!byTitle.has(k)) byTitle.set(k, []);
    const parts = byTitle.get(k);
    const same = parts.filter(q => [...names].some(n => q.names.has(n)));
    const joined = { names: new Set([...names, ...same.flatMap(q => [...q.names])]), works: [...same.flatMap(q => q.works), w] };
    byTitle.set(k, [...parts.filter(q => !same.includes(q)), joined]);
  }
  const groups = new Map([...byTitle].flatMap(([k, parts]) => parts.map((q, i) => [`${k}/${i}`, q.works])));
  const drop = new Map();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const main = g.find(w => !w.from_crawl && !w.from_memo) || g.reduce((a, b) => ((b.ch?.n || 0) > (a.ch?.n || 0) ? b : a));
    for (const w of g) {
      if (w === main) continue;
      if (w.url && w.site_id !== main.site_id && !(main.also ||= []).some(x => x[0] === w.site_id)) main.also.push([w.site_id, w.url]);
      if (!main.schedule && w.schedule) main.schedule = w.schedule;
      if (!main.cover_color && w.cover_color) { main.cover_color = w.cover_color; main.cover_color_bottom = w.cover_color_bottom; }
      if (!main.title_kana && w.title_kana) main.title_kana = w.title_kana;
      if (w.tags?.length) main.tags = [...new Set([...(main.tags || []), ...w.tags])];
      drop.set(w.work_id, main.work_id);
    }
  }
  if (!drop.size) return 0;
  master.works = master.works.filter(w => !drop.has(w.work_id));
  master.chapters = master.chapters.filter(c => !drop.has(c.work_id));
  master.moved ||= {};
  for (const [k, v] of Object.entries(master.moved)) if (drop.has(v)) master.moved[k] = drop.get(v);
  for (const [from, to] of drop) master.moved[from] = to;
  return drop.size;
}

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

// 「手入力」タブで選べる色の名前（カラーコードを直接書いてもよい）
const COLOR_NAMES = { 赤: '#C8322B', オレンジ: '#EA5415', 黄: '#FFDF00', 黄緑: '#9CC93B', 緑: '#009968', 水色: '#6EC3E6', 青: '#2A6FC4', 紺: '#1F2F5C', 紫: '#7A4FA3', ピンク: '#F08CB0', 茶: '#7B4A2B', ベージュ: '#EEE9D2', 白: '#F7F6F1', グレー: '#8C8C8C', 黒: '#222222' };

// 管理表の「手入力」タブの作品を足す。列：作品名・作者・サイト名・URL・連載曜日（「完結」「読切」もここ）・メインの色・差し色・読みがな
//   同じURLか、同じ作品名＋同じ作者の作品がすでにあるときは、新しく作らず、連載曜日・色・読みがなだけを使う
// fromList：書き写したリストから。すでにある作品は、空いているところ（連載曜日・作者・読みがな）だけを補う
export function mergeHand(master, table, { fromList = false } = {}) {
  const plain = s => (s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
  const keyOf = u => { try { const x = new URL(u); return (x.hostname.replace(/^www\./, '') + x.pathname + (x.search || '')).replace(/\/$/, ''); } catch { return ''; } };
  const hash = s => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return (h >>> 0).toString(36); };
  const split = s => (s || '').split(/[、,／/]/).map(x => x.trim()).filter(Boolean);
  const byUrl = new Map(), byTitle = new Map();
  for (const w of master.works) {
    if (w.url) byUrl.set(keyOf(w.url), w);
    const t = plain(w.title); if (!byTitle.has(t)) byTitle.set(t, []); byTitle.get(t).push(w);
  }
  const shotUrls = new Set(master.oneshots.map(o => keyOf(o.url)).filter(Boolean));
  const shotNames = new Set(master.oneshots.map(o => plain(o.title) + '|' + plain((o.author || '').split('、')[0])));
  const notes = [], seen = new Set([...master.works.map(w => w.work_id), ...master.oneshots.map(o => o.oneshot_id)].filter(x => x.startsWith('hand-')));
  let added = 0, joined = 0;
  for (const [i, r] of table.entries()) {
    const [title, authorsText, siteName, url, day, c1, c2, kana] = Array.from({ length: 8 }, (_, k) => (r[k] || '').trim());
    if (!title && !url) continue;
    if (!title) { notes.push(`${i + 3}行目：作品名がないので飛ばしました`); continue; }
    if (url && !/^https?:\/\/\S+$/.test(url)) { notes.push(`${i + 3}行目「${title}」：URLの形が正しくないので、URLなしで登録しました`); }
    const link = /^https?:\/\/\S+$/.test(url || '') ? url : '';
    const names = split(authorsText);
    const color = (v) => {
      if (!v) return null;
      const s = v.normalize('NFKC');
      if (COLOR_NAMES[v]) return COLOR_NAMES[v];
      if (/^#?[0-9a-f]{6}$/i.test(s)) return '#' + s.replace('#', '').toUpperCase();
      notes.push(`${i + 3}行目「${title}」：色「${v}」が読み取れないので、使いませんでした`); return null;
    };
    const top = color(c1), bottom = color(c2);
    const schedule = ['完結', '読切'].includes(day) ? '' : (day || '');
    const have = (link && byUrl.get(keyOf(link))) || (byTitle.get(plain(title)) || []).find(w => !names.length || !(w.authors || []).length || w.authors.some(a => names.some(n => plain(n) === plain(a.name))));
    if (have && fromList) {
      if (!have.schedule && schedule) have.schedule = schedule;
      if (!(have.authors || []).length && names.length) have.authors = names.map(name => ({ name, role: '' }));
      if (!have.title_kana && kana) have.title_kana = kana;
      // 書き写したリストの作品として記録していた人のために、IDの引っ越し先を残す
      if (!have.from_memo) (master.moved ||= {})[`hand-${hash(link ? keyOf(link) : plain(title))}`] = have.work_id;
      joined++; continue;
    }
    if (day === '読切' && ((link && shotUrls.has(keyOf(link))) || shotNames.has(plain(title) + '|' + plain(names[0])))) { joined++; continue; }
    if (have && day !== '読切') { if (schedule) { have.schedule = schedule; have.next = ''; } if (day === '完結') have.finished = true; if (top) { have.cover_color = top; have.cover_color_bottom = bottom; } if (kana) have.title_kana = kana; joined++; continue; }
    // IDはURL（なければ作品名）から決める。あとで作品名や作者を直しても、利用者の記録が切れない
    const id = `hand-${hash(link ? keyOf(link) : plain(title))}`;
    if (seen.has(id)) { notes.push(`${i + 3}行目「${title}」：同じ作品が上の行にあるので飛ばしました`); continue; }
    seen.add(id);
    let site = siteName && master.sites.find(s => plain(s.name) === plain(siteName));
    if (!site && siteName) { site = { site_id: `hand-${hash(plain(siteName))}`, name: siteName, url: link ? new URL(link).origin + '/' : '' }; master.sites.push(site); }
    if (day === '読切') master.oneshots.push({ oneshot_id: id, title, author: names.join('、'), site_id: site?.site_id || '', url: link, published_at: '', award_name: null, award_rank: null, cover: null, cover_color: top, cover_color_bottom: bottom });
    else master.works.push({ work_id: id, title, title_kana: kana, format: 'Web連載', volumes_complete: false, latest_chapter: null, authors: names.map(name => ({ name, role: '' })), publisher: site?.publisher || '',
      magazine: siteName, cover_color: top, cover_color_bottom: bottom, read_at: [], site_id: site?.site_id || '', url: link, schedule, finished: day === '完結', provisional: false, from_memo: true, from_list: fromList });
    added++;
  }
  if (added || joined || notes.length) notes.unshift(`${added}件を足し、${joined}件はすでにある作品だったので書いた曜日・色・読みがなだけを使いました`);
  return notes;
}

// 巡回で足した作品を、短い配列の形にまとめる（同じ項目名を何千回も書かないため。アプリ側で元の形に戻す）
// 並び：[作品ID, 作品名, 作家（タブ区切り）, サイトID, URL（サイトのURLからの続き）, 上の色, 下の色, 最新話, 話数, 最新話の日付, サイト上の全話数, 更新曜日, 完結/一覧から消えた, 仮]
export const COMPACT_KEYS = ['work_id', 'title', 'authors', 'site_id', 'url', 'cover_color', 'cover_color_bottom', 'latest_chapter', 'ch_n', 'ch_last', 'ch_total', 'schedule', 'finished', 'provisional', 'next', 'kana', 'also', 'tags', 'vols', 'pub', 'year'];
export function compactWorks(master) {
  const site = new Map(master.sites.map(x => [x.site_id, x]));
  const keep = [], rows = [];
  for (const w of master.works) {
    if (!w.from_crawl && !w.from_memo) { keep.push(w); continue; }
    const base = site.get(w.site_id)?.url || '';
    const url = w.url && base && w.url.startsWith(base) ? w.url.slice(base.length) : (w.url || '');
    rows.push([w.work_id, w.title, (w.authors || []).map(a => a.name).join('\t'), w.site_id || '', url,
      (w.cover_color || '').replace('#', ''), (w.cover_color_bottom || '').replace('#', ''), w.latest_chapter ?? 0,
      w.ch?.n ?? 0, w.ch?.last || '', w.ch?.total ?? 0, w.schedule || '', w.finished ? 1 : 0, w.provisional ? 1 : 0, w.next || '', w.title_kana || '',
      // ほかに読める場所：「サイトID URL」を空白区切りで（URLに空白は入らない）
      (w.also || []).map(x => `${x[0]} ${x[1]}`).join('\t'), (w.tags || []).join(' '),
      // 同じ作品の単行本から：巻数・出版社・始まった年（なければ空）
      w.vols || 0, w.book_publisher || '', w.year || 0]);
  }
  master.works = keep;
  master.works_c = { keys: COMPACT_KEYS, rows };
  // 読切も同じ考え方で短くする（賞や表紙のある読切はそのまま）
  const shotKeys = ['oneshot_id', 'title', 'author', 'site_id', 'url', 'published_at', 'cover_color', 'cover_color_bottom'];
  const shotRows = [], shotKeep = [];
  for (const o of master.oneshots) {
    if (o.award_name || o.cover || o.provisional) { shotKeep.push(o); continue; }
    const base = site.get(o.site_id)?.url || '';
    shotRows.push([o.oneshot_id, o.title, o.author || '', o.site_id, o.url && base && o.url.startsWith(base) ? o.url.slice(base.length) : (o.url || ''), o.published_at || '', (o.cover_color || '').replace('#', ''), (o.cover_color_bottom || '').replace('#', '')]);
  }
  master.oneshots = shotKeep;
  master.oneshots_c = { keys: shotKeys, rows: shotRows };
  return rows.length;
}

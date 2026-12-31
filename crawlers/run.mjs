// 巡回の入口。
//   node crawlers/run.mjs --site manga-one --mode light   … 一覧を見て、最新話の日付が変わった作品だけ詳しく見る（毎日）
//   node crawlers/run.mjs --site manga-one --mode full    … 全作品を詳しく見直す（週1回）
//   --limit 5 を付けると、詳しく見る作品を5件までにする（試すとき用）
// 結果は data/crawl/<site>.json に書く。管理表には書かない（管理表の値が優先されるのは build.mjs の側）。
import { openBrowser, openFetcher, loadJson, saveJson, nowJst } from './lib.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const siteId = opt('--site', 'manga-one');
if (siteId === 'memo') args.push('--mode', 'memo');
const mode = siteId === 'memo' ? 'memo' : opt('--mode', 'light');
const limit = Number(opt('--limit', 0)) || Infinity;

// --site giga のようにまとめの名前なら、中のサイトを1つずつ順に回す（1つが失敗しても次へ進む）
const { GROUPS } = await import('./groups.mjs');
// 時間の上限（CRAWL_DEADLINE＝この時刻〔秒〕を過ぎたら、新しく読むのをやめて保存する）。
// ジョブが時間切れで止められると、それまで読んだ分も保存されないため
const DEADLINE = Number(process.env.CRAWL_DEADLINE || 0) * 1000;
const late = () => DEADLINE > 0 && Date.now() > DEADLINE;
if (GROUPS[siteId]) {
  const { spawnSync } = await import('node:child_process');
  let bad = 0;
  for (const id of GROUPS[siteId]) {
    if (late()) { console.log(`\n=== ${id} ===\n  時間の上限に達したので、次回に回します`); continue; }
    console.log(`\n=== ${id} ===`);
    const r = spawnSync(process.execPath, [new URL(import.meta.url).pathname, '--site', id, '--mode', mode, ...(Number.isFinite(limit) ? ['--limit', String(limit)] : [])], { stdio: 'inherit' });
    if (r.status !== 0) bad++;
  }
  console.log(`\nまとめ：${GROUPS[siteId].length}サイトのうち、失敗 ${bad}サイト`);
  process.exit(bad === GROUPS[siteId].length ? 1 : 0);
}

// --mode memo：「URLメモ」タブのURLだけを読む
if (mode === 'memo') {
  const { runMemo } = await import('./memo.mjs');
  const adapters = await Promise.all(['manga-one', 'magapoke', 'kadocomi', ...GROUPS.giga, ...GROUPS.pixiv, ...GROUPS.web, ...GROUPS.web2].map(id => import(`./sites/${id}.mjs`)));
  const n = await runMemo(adapters);
  console.log(`URLメモ：${n}件を読みました`);
  process.exit(0);
}

const mod = await import(`./sites/${siteId}.mjs`);
const { site } = mod;
const path = `data/crawl/${site.site_id}.json`;
const state = await loadJson(path, { site, first_run_at: null, titles: {} });
state.site = site;
const firstRun = !state.first_run_at;
const now = nowJst();

const b = site.browser === false ? openFetcher() : await openBrowser(site.hosts ? [site.host, ...site.hosts] : site.host);
let checked = 0, failed = 0;
try {
  const serials = await mod.listSerials(b, state.titles, mode === 'full' || firstRun ? 'full' : 'light');
  const oneshots = mod.listOneshots ? await mod.listOneshots(b, { titles: state.titles, serials, mode: mode === 'full' || firstRun ? 'full' : 'light' }) : new Map();
  // 連載の一覧と中身がほとんど同じなら、読切だけの一覧ではないとみなして使わない
  const both = [...oneshots.keys()].filter(id => serials.has(id)).length;
  if (both > serials.size * 0.5) { console.log('読切の一覧が連載の一覧と同じ内容なので使いません'); oneshots.clear(); }
  const finished = mod.listFinished ? await mod.listFinished(b) : new Map();
  if (serials.size < (site.minList ?? 10)) throw new Error(`連載一覧が ${serials.size} 件しか読めませんでした。画面の作りが変わった可能性があります`);
  console.log(`連載 ${serials.size}件・読切 ${oneshots.size}件・完結 ${finished.size}件を一覧で見つけました`);

  const todo = [];
  const touch = (id, info, kind) => {
    const old = state.titles[id];
    const t = old || { first_seen_at: now, baseline: firstRun };
    Object.assign(t, { kind: (t.from_memo && t.kind === '読切') || t.site_oneshot ? '読切' : kind, title: (info.title === '（読み取り待ち）' && t.title) || info.title || t.title || '', url: info.url, last_listed_at: now });
    if (info.schedule) t.list_schedule = info.schedule;
    if (info.thumb) t.thumb = info.thumb;
    if (info.award) t.award = true; // 新人賞のページに出ていた作品
    if (info.published) t.published = info.published; // 話を開かなくても、一覧に公開日が出ているとき
    if (info.round) t.round = info.round;
    if (info.tags?.length) t.tags = info.tags; // 一覧に出ているジャンル
    if (info.rss && !t.rss) t.rss = info.rss; // 一度調べ直したRSSの場所は上書きしない
    if (info.author && !t.authors) t.authors = info.author.split(/[/／,、]/).map(s => s.trim()).filter(Boolean);
    if (kind === '連載' && (info.listOnly || site.readOnce)) t.generic = true; // 話の一覧がなくても、連載として載せる
    // 一覧に出ている更新日を控えておく（何回分かたまると、更新の曜日を推定できる）
    if (info.date) t.seen_dates = [...new Set([...(t.seen_dates || []), info.date])].sort().slice(-12);
    if (info.listOnly) t.list_only = true; else delete t.list_only;
    if (info.list_date !== undefined) { t.changed = t.list_date !== info.list_date; t.list_date = info.list_date; }
    state.titles[id] = t;
    // 前からある読切は、一覧に出ている情報だけ使う（1つずつ開かない）。読切は一度読めば変わらないので、総点検でも読み直さない
    if (info.listOnly || (kind === '読切' && t.checked_at && site.browser === false)) return;
    if (site.readOnce) { if (!t.checked_at) todo.push(id); return; } // 作品ページは1回だけ読むサイト
    if (mode === 'full' || !old || !old.checked_at || t.changed || (site.thumbVersion && old.thumb_v !== site.thumbVersion) || (site.readsEveryDay && !info.list_date)) todo.push(id);
  };
  for (const [id, info] of serials) touch(id, info, oneshots.has(id) ? '読切' : '連載');
  for (const [id, info] of oneshots) if (!serials.has(id)) touch(id, info, '読切');
  // 完結した連載（連載中の一覧にも出ている作品は、連載中として扱う）
  for (const [id, info] of finished) if (!serials.has(id) && !oneshots.has(id)) { touch(id, info, '連載'); state.titles[id].ended = true; }
  for (const id of serials.keys()) delete state.titles[id].ended;
  // 一覧から消えた作品は消さずに印を付ける（完結・掲載終了の可能性）
  // （一覧の先頭だけを見た日は、消えたかどうか分からないので何もしない）
  if (!serials.partial) for (const [id, t] of Object.entries(state.titles)) if (t.last_listed_at && t.last_listed_at !== now) t.unlisted = true; else delete t.unlisted;

  // まだ一度も読んでいない作品を先に読む（読み直しが多い日に、新しい作品が後回しにならないように）
  todo.sort((a, c) => !!state.titles[a].checked_at - !!state.titles[c].checked_at);
  const cap = Math.min(limit, site.maxPerRun || Infinity);
  for (const id of todo.slice(0, cap)) {
    if (late()) { console.log('  時間の上限に達したので、残りは次回に読みます'); break; }
    const t = state.titles[id];
    try {
      const d = await mod.readTitle(b, t.url, { rss: t.rss, schedule: t.list_schedule, title: t.title });
      Object.assign(t, {
        authors: d.authors.length ? d.authors : (t.authors || []), schedule: d.schedule || t.list_schedule || '', next_update: d.next_update, total: d.total,
        ...(d.rss ? { rss: d.rss } : {}),
        ...(d.title && (!t.title || t.title === '（読み取り待ち）') ? { title: d.title } : {}),
        ...(d.thumb ? { thumb: d.thumb } : {}),
        ...(d.status ? { status: d.status } : {}),
        ...(d.generic ? { generic: true } : {}),
        ...(d.rating ? { rating: d.rating } : {}),
        ...(d.language ? { language: d.language } : {}),
        ...(d.oneshot ? { kind: '読切' } : {}),
        // 読切を探して開いたら読切ではなかった作品は、印を付けて、アプリに載せない・次から開かない
        ...(d.notOneshot && t.kind === '読切' ? { kind: '対象外' } : {}),
        ...(d.collection ? { collection: true } : {}),
        ...(d.magazine ? { magazine: d.magazine } : {}),
        chapters: d.chapters, volumes: d.volumes, checked_at: now,
      });
      if (site.thumbVersion) t.thumb_v = site.thumbVersion; // 画像の読み方を直したサイトは、読み直し済みの印を付ける
      // 作品ページに「読切」と書いてあった作品（カドコミなど）は、開かない日も読切のままにする（一覧だけでは見分けられないため）
      if (d.oneshot) t.site_oneshot = true; else if (d.oneshot === false) delete t.site_oneshot;
      delete t.changed; delete t.error;
      checked++;
      console.log(`  ✓ ${t.title}：${d.chapters.length}話${d.total && d.total !== d.chapters.length ? `（サイト上は全${d.total}話）` : ''}`);
    } catch (e) {
      failed++; t.error = String(e.message || e).slice(0, 200);
      console.log(`  × ${t.title}：${t.error}`);
    }
  }
  // 作品の色（メイン色と差し色）を、作品画像から取り出す
  const { colorize } = await import('./colors.mjs');
  state.colors_run = await colorize(state, Number(process.env.COLOR_LIMIT || 1000));
  if (!state.first_run_at) state.first_run_at = now;
  state.last_run = { at: now, mode, listed: serials.size + oneshots.size, checked, failed, left: Math.max(0, todo.length - checked - failed) };
} finally {
  await b.close();
  await saveJson(path, state);
}
console.log(`詳しく見た ${checked}件・失敗 ${failed}件`);
if (failed > 0 && checked === 0) process.exit(1);

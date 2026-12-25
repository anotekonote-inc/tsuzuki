// 「URLメモ」タブに貼られたURLを読む。
//   - 巡回の部品があるサイト（いまはマンガワン）のURL → その部品で作品ページを詳しく読み、そのサイトの結果に足す
//   - それ以外のサイトのURL → そのページを1回だけ開き、題名・サイト名など、ページが自分で示している情報（OGPなど）だけを読む
//   - X（旧Twitter）のURL → 読まない（Xの規約が自動での取得を禁じているため）。投稿の中のリンク先を貼ってもらう
// 結果は data/crawl/memo.json に書く。1つのURLは一度読めば読み直さない（失敗は3回まで試す）。
import { readFile } from 'node:fs/promises';
import { parseCSV } from '../scripts/csv.mjs';
import { openBrowser, loadJson, saveJson, nowJst, sleep, USER_AGENT, REQUEST_GAP_MS } from './lib.mjs';

import { execSync } from 'node:child_process';
import { blockedReason } from './blocked.mjs';

const MEMO_GID = 12;

// GitHub Actions の上では、ブラウザが要るURLがあったときだけブラウザを入れる（URLメモの見回りを軽くするため）
let installed = false;
function ensureBrowserInstalled() {
  if (installed || !process.env.GITHUB_ACTIONS) return;
  execSync('npx playwright install --with-deps chromium', { stdio: 'inherit' });
  installed = true;
}
const PATH = 'data/crawl/memo.json';
const MAX_TRY = 3;

export const isX = u => /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\//i.test(u);
export const normUrl = u => { try { const x = new URL(u.trim()); x.hash = ''; return x.toString(); } catch { return null; } };

async function readMemoRows() {
  // 試すとき：MEMO_CSV=手元のCSV で、管理表の代わりにそのファイルを読む
  if (process.env.MEMO_CSV) return parseCSV(await readFile(process.env.MEMO_CSV, 'utf8')).slice(2).map(r => ({ date: r[0] || '', raw: (r[1] || '').trim(), url: normUrl(r[1] || ''), memo: (r[2] || '').trim() })).filter(r => r.url);
  const config = JSON.parse(await readFile(new URL('../sheet.config.json', import.meta.url), 'utf8'));
  const res = await fetch(`${config.published_base}?gid=${MEMO_GID}&single=true&output=csv`);
  if (!res.ok) throw new Error(`「URLメモ」タブを読めませんでした（HTTP ${res.status}）`);
  const rows = parseCSV(await res.text()).slice(2); // 1行目：日本語の見出し、2行目：英語の見出し
  return rows.map(r => ({ date: r[0] || '', raw: (r[1] || '').trim(), url: normUrl(r[1] || ''), memo: (r[2] || '').trim() })).filter(r => r.url);
}

// robots.txt で、そのページを読むことが禁じられていないか（簡易版：User-agent: * と TsuzukiBot の Disallow を見る）
async function robotsAllows(url) {
  const u = new URL(url);
  try {
    const res = await fetch(`${u.origin}/robots.txt`, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(15000) });
    if (!res.ok) return true;
    let applies = false; const rules = [];
    for (const raw of (await res.text()).split('\n')) {
      const line = raw.replace(/#.*/, '').trim();
      const m = line.match(/^([\w-]+)\s*:\s*(.*)$/); if (!m) continue;
      const [k, v] = [m[1].toLowerCase(), m[2].trim()];
      if (k === 'user-agent') applies = v === '*' || /tsuzukibot/i.test(v);
      else if (applies && (k === 'disallow' || k === 'allow') && v) rules.push([k, v]);
    }
    const path = u.pathname + u.search;
    const hit = rules.filter(([, v]) => path.startsWith(v.replace(/\*.*$/, ''))).sort((a, b) => b[1].length - a[1].length)[0];
    return !hit || hit[0] === 'allow';
  } catch { return true; }
}

const decode = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).trim();
function meta(html, key) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*>`, 'i');
  const tag = html.match(re)?.[0];
  return tag ? decode(tag.match(/content=["']([^"']*)["']/i)?.[1] || '') : '';
}

// サイトの部品がないページ：題名などをページの見出し情報から読む
async function readGeneric(url) {
  const res = await fetch(url, { headers: { 'user-agent': USER_AGENT, 'accept-language': 'ja' }, redirect: 'follow', signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = (await res.text()).slice(0, 400000);
  const site = meta(html, 'og:site_name') || new URL(res.url).hostname;
  let title = meta(html, 'og:title') || decode(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] || '');
  // 「作品名 | サイト名」「作品名 - サイト名」のサイト名を外す
  for (const sep of [' | ', '｜', ' - ', ' – ', ' — ']) {
    const parts = title.split(sep);
    if (parts.length > 1 && parts.slice(1).some(p => site && p.includes(site.replace(/\s/g, '').slice(0, 4)))) { title = parts[0]; break; }
  }
  const author = meta(html, 'author') || meta(html, 'twitter:creator') || '';
  return { title: title.trim(), site, author, final_url: res.url };
}

export async function runMemo(adapters) {
  const state = await loadJson(PATH, { items: {} });
  const rows = await readMemoRows();
  const now = nowJst();
  for (const r of rows) if (state.items[r.url]) Object.assign(state.items[r.url], { memo: r.memo, raw: r.raw });
  const todo = rows.filter(r => { const it = state.items[r.url]; return !it || (it.status === 'error' && (it.tries || 0) < MAX_TRY); });
  console.log(`URLメモ：${rows.length}件のうち、読むのは ${todo.length}件`);
  // 新しいURLがなければ何も書かない（結果ファイルが変わらないので、保存も反映も起きない）
  if (!todo.length) return 0;
  const browsers = new Map();
  let n = 0;
  try {
    for (const r of todo) {
      const it = state.items[r.url] || { first_seen_at: now };
      Object.assign(it, { memo: r.memo, raw: r.raw, checked_at: now });
      state.items[r.url] = it;
      if (isX(r.url)) { Object.assign(it, { status: 'x', note: 'Xは自動で読めません。投稿の中のリンク先のURLを貼ってください' }); continue; }
      const why = blockedReason(r.url);
      if (why) { Object.assign(it, { status: 'robots', note: `このサイトは読みません（${why}）。管理表に手で入れてください` }); continue; }
      // サイトのトップページは作品ではないので足さない（巡回するサイトは「巡回サイト」タブで管理する）
      if (/^\/?$/.test(new URL(r.url).pathname)) { Object.assign(it, { status: 'site', note: 'サイトのトップページです。作品のページのURLを貼ってください（サイトごと巡回したいときは「巡回サイト」タブで管理します）' }); continue; }
      const host = new URL(r.url).hostname.replace(/^www\./, '');
      const ad = adapters.find(a => host.endsWith(a.site.host));
      try {
        if (n++) await sleep(REQUEST_GAP_MS);
        if (ad && ad.idFromUrl(r.url)) {
          // 部品があるサイト：そのサイトの結果に足す（巡回の一覧に載っていない作品でも）
          const id = ad.idFromUrl(r.url);
          if (!browsers.has(ad.site.site_id)) { ensureBrowserInstalled(); browsers.set(ad.site.site_id, await openBrowser(ad.site.host)); }
          const b = browsers.get(ad.site.site_id);
          const d = await ad.readTitle(b, r.url);
          const sitePath = `data/crawl/${ad.site.site_id}.json`;
          const s = await loadJson(sitePath, { site: ad.site, first_run_at: now, titles: {} });
          const t = s.titles[id] || { first_seen_at: now, baseline: false };
          Object.assign(t, {
            kind: /読切/.test(r.memo) ? '読切' : (t.kind || '連載'), title: t.title || d.title.replace(/^第?\d+話\s*\|\s*/, ''), url: t.url || r.url,
            authors: d.authors, schedule: d.schedule, next_update: d.next_update, total: d.total, chapters: d.chapters, volumes: d.volumes,
            checked_at: now, from_memo: true,
          });
          s.titles[id] = t;
          await saveJson(sitePath, s);
          Object.assign(it, { status: 'ok', site_id: ad.site.site_id, site_title_id: id, title: t.title, site: ad.site.name });
          delete it.error;
        } else {
          if (!(await robotsAllows(r.url))) { Object.assign(it, { status: 'robots', note: 'このページはサイトの設定（robots.txt）で自動での読み取りが断られているため、読みませんでした' }); continue; }
          const g = await readGeneric(r.url);
          if (!g.title) throw new Error('題名を読み取れませんでした');
          Object.assign(it, { status: 'ok', ...g });
          delete it.error;
        }
      } catch (e) {
        Object.assign(it, { status: 'error', error: String(e.message || e).slice(0, 200), tries: (it.tries || 0) + 1 });
      }
      console.log(`  ${it.status === 'ok' ? '✓' : '×'} ${r.url} ${it.title || it.error || it.note || ''}`);
    }
  } finally {
    for (const b of browsers.values()) await b.close();
    state.last_run = { at: now, rows: rows.length, read: todo.length };
    await saveJson(PATH, state);
  }
  return todo.length;
}

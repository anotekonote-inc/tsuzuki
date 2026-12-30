// サイトマップで作品の一覧を作り、作品ページが共有用に出している題名・画像（og:title・og:image）だけを読む共通部品。
// サイトごとの作りに合わせた細かい部品（話の一覧まで読むもの）を作るまでの、作品を載せるための入口。
// ・サイトマップは検索エンジン向けにサイトが公開しているもの。robots.txt で禁止されていないことを確かめて使う。
// ・作品ページは1回ずつ読み、題名・作者・画像のURL（色を取るためだけ）を取る。話の一覧は取らない。
// ・更新の見分けはサイトマップの更新日時（lastmod）。
import { decodeHtml } from '../lib.mjs';

export function makeSitemapSite(site, { sitemaps, workRe, keyOf = m => m[1], parse, pickImage }) {
  const idFromUrl = (url) => { const m = url.match(workRe); return m ? keyOf(m) : null; };

  async function listSerials(b) {
    const out = new Map();
    const queue = [...sitemaps];
    for (let n = 0; queue.length && n < 40; n++) {
      let xml;
      try { xml = await b.get(queue.shift()); } catch { continue; }
      for (const m of xml.matchAll(/<sitemap>\s*<loc>([^<]+)<\/loc>/g)) queue.push(decodeHtml(m[1]));
      for (const m of xml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?/g)) {
        const url = decodeHtml(m[1]);
        const mm = url.match(workRe);
        if (!mm) continue;
        const id = keyOf(mm);
        const prev = out.get(id);
        if (!prev || (m[2] && m[2] > (prev.list_date || ''))) out.set(id, { title: '', url, list_date: m[2] || prev?.list_date || '' });
      }
    }
    // 更新日時がどの作品も同じサイト（サイトマップを作った時刻が入るマンガUP!など）では、更新の見分けに使えない。
    // 使うと毎日すべての作品を読み直してしまうので、日時を捨てて、作品ページは初めて見つけたときだけ読む
    const minutes = new Map();
    for (const v of out.values()) if (v.list_date) { const k = v.list_date.slice(0, 16); minutes.set(k, (minutes.get(k) || 0) + 1); }
    if (out.size >= 50 && Math.max(0, ...minutes.values()) > out.size * 0.9) for (const v of out.values()) delete v.list_date;
    return out;
  }

  async function readTitle(b, url) {
    const html = await b.get(url);
    const og = (k) => decodeHtml((html.match(new RegExp(`<meta[^>]+property=["']og:${k}["'][^>]+content=["']([^"']*)["']`)) || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+property=["']og:${k}["']`)) || [])[1] || '');
    const p = parse(og('title'), html) || {};
    if (!p.title) throw new Error('作品名を読み取れませんでした');
    // 色を取る画像。サイト共通の宣伝画像は作品の色にならないので使わない（サイトごとの見分け方があれば pickImage）
    const image = pickImage ? pickImage(og('image'), html, url) : (/ogp|card\.png|shareOGP|opengraph|twitter_card|default/i.test(og('image')) ? '' : og('image'));
    return { title: p.title, authors: p.authors || [], total: null, schedule: '', next_update: null, chapters: [], volumes: [],
      thumb: image || undefined, generic: true };
  }

  return { site: { ...site, browser: false, minList: 1, maxPerRun: site.maxPerRun || 800 }, idFromUrl, listSerials, readTitle };
}

// 「作品名 | サイト名」などから、サイト名や宣伝の文言を外す
export const cut = (s, ...parts) => { let t = s; for (const p of parts) t = t.split(p)[0]; return t.trim(); };

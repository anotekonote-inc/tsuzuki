// GigaViewer（はてな）で作られたサイトの共通部品。少年ジャンプ＋・サンデーうぇぶり など。
// これらのサイトは、作品ごとに公式のRSS（/rss/series/<作品ID>）を出している。RSSは、更新を機械で受け取るために
// サイト自身が用意している窓口なので、画面を開くより負担が小さい。ブラウザは使わない。
// 取るもの：連載一覧（作品名・作者・曜日）、RSS（話の番号・日付・無料になる日）。画像や作品紹介の文章は保存しない。
import { decodeHtml, jstDate } from '../lib.mjs';

export function makeGigaViewer(site) {
  const BASE = site.url.replace(/\/$/, "");
  const idFromUrl = () => null; // URLの話IDから作品IDは分からないので、URLメモではページを開いて調べる（下の readTitle）

  // 連載一覧：「最初の話のURL」を作品のキーにする（作品IDはRSSを読むときに調べて覚えておく）
  async function listSerials(b) {
    const html = await b.get(`${BASE}/series`);
    const out = new Map();
    let section = '';
    const re = /<h[23][^>]*class="[^"]*(?:series-list-date-week|series-section-title)[^"]*"[^>]*>([^<]*)<|<li class="(?:series-list-item|webry-series-item[^"]*)">([\s\S]*?)<\/li>/g;
    for (const m of html.matchAll(re)) {
      if (m[1] !== undefined) { section = decodeHtml(m[1]); continue; }
      const li = m[2];
      if (/連載終了|読切/.test(section)) continue;
      const href = (li.match(/href="(https?:\/\/[^"]+\/episode\/\d+)"/) || [])[1];
      const title = decodeHtml((li.match(/class="[^"]*(?:series-list-title|series-title)[^"]*">([\s\S]*?)<\/h[24]>/) || [])[1]);
      const author = decodeHtml((li.match(/class="(?:series-list-author|author)">([\s\S]*?)<\/(?:h3|p)>/) || [])[1]);
      const updated = (li.match(/data-datetime="([^"]+)"/) || [])[1] || '';
      if (!href || !title) continue;
      const key = href.match(/episode\/(\d+)/)[1];
      if (!out.has(key)) out.set(key, { title, url: href, author, schedule: section.replace(/の作品$/, '').replace(/^(.)曜日$/, '毎週$1曜'), list_date: updated });
    }
    return out;
  }

  // 作品のRSSを読む。作品IDが分からなければ、話のページを1回開いてRSSの場所を調べる
  async function readTitle(b, url, known = {}) {
    let rss = known.rss;
    if (!rss) {
      const page = await b.get(url);
      rss = (page.match(/href="([^"]*\/rss\/series\/\d+)"/) || [])[1];
      if (!rss) throw new Error('RSSの場所が見つかりませんでした');
    }
    const xml = await b.get(rss);
    const chTitle = decodeHtml((xml.match(/<channel>\s*<title>([\s\S]*?)<\/title>/) || [])[1]);
    const title = (chTitle.match(/（(.+)）$/) || [])[1] || chTitle;
    const now = Date.now();
    const chapters = [];
    const authors = new Set();
    for (const it of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const x = it[1];
      const get = tag => decodeHtml((x.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`)) || [])[1]);
      const raw = get('title');
      const link = get('link');
      const free = get('giga:freeTermStartDate');
      const author = get('author'); if (author) author.split(/[/／,、]/).forEach(a => a.trim() && authors.add(a.trim()));
      // 「[110話]ケントゥリア」→ 第110話。番号がない回（「番外編」など）は題名をそのまま使う
      const num = raw.match(/^\[(?:第)?(\d+(?:\.\d+)?)話(?:\s*[-‐]\s*(\d+))?\]/);
      // 「[第1話]副題」「第1話 副題」のどちらの書き方にも合わせる
      const br = raw.match(/^\[([^\]]*)\]\s*(.*)$/);
      const plain = raw.match(/^(第?\d+(?:\.\d+)?話(?:[-‐（(]\d+[)）]?)?)\s*(.*)$/);
      let label = br ? br[1] : plain ? plain[1] : raw;
      let sub = br ? br[2] : plain ? plain[2] : '';
      if (num) label = `第${num[1]}話${num[2] ? `（${num[2]}）` : ''}`;
      chapters.push({
        cid: (link.match(/episode\/(\d+)/) || [])[1] || null,
        label, subtitle: sub && sub.trim() !== title ? sub.trim() : '',
        date: jstDate(free || get('pubDate')),
        badge: free && new Date(free).getTime() > now ? '先読' : null,
      });
    }
    chapters.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.cid || '').localeCompare(b.cid || ''));
    return { title, authors: [...authors], chapters, volumes: [], total: chapters.length, rss, schedule: known.schedule || '', next_update: null };
  }

  return { site: { ...site, browser: false, readsEveryDay: true }, idFromUrl, listSerials, readTitle };
}

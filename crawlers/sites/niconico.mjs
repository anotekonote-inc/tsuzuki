// ニコニコ漫画（ドワンゴ）の公式レーベルの共通部品。 https://manga.nicovideo.jp/official/<レーベル>
// 確認（2026-12-25）：robots.txt は空（禁止なし）。利用規約（ニコニコ漫画 利用規約）に巡回の禁止なし。
// 取るもの：レーベルの作品一覧（作品名・作者・最終更新日）、作品ページの話の一覧（番号・題名）、作品のRSS（話の日付）。
// 作品ページには、いま読める話だけが並ぶ作品がある（その場合は途中の話が抜ける）。ブラウザは使わない。
import { decodeHtml, jstDate } from '../lib.mjs';

const BASE = 'https://manga.nicovideo.jp';

export function makeNico(label, site) {
  const idFromUrl = (url) => (url.match(/manga\.nicovideo\.jp\/comic\/(\d+)/) || [])[1] || null;

  async function listSerials(b) {
    const html = await b.get(`${BASE}/official/${label}`);
    const out = new Map();
    for (const m of html.matchAll(/<td class="serial_item(?: simple)?">([\s\S]*?)<\/td>/g)) {
      const block = m[1];
      const id = (block.match(/href="\/comic\/(\d+)/) || [])[1];
      const title = decodeHtml((block.match(/class="serial_item_title">([\s\S]*?)<\/a>/) || [])[1] || '');
      const author = decodeHtml((block.match(/class="author"><span>作者：<\/span>([\s\S]*?)<\/p>/) || [])[1] || '');
      const date = decodeHtml((block.match(/class="date_balloon">([^<]*)</) || [])[1] || '');
      const thumb = (block.match(/class="serial_big_thumg[^"]*" data-original="([^"]+)"/) || block.match(/<img[^>]+(?:data-original|src)="(https:[^"]+)"/) || [])[1];
      if (id && title && !out.has(id)) out.set(id, { title, url: `${BASE}/comic/${id}`, author, list_date: date, thumb });
    }
    return out;
  }

  async function readTitle(b, url) {
    const id = idFromUrl(url);
    const page = await b.get(`${BASE}/comic/${id}`);
    const dates = new Map();
    try {
      const rss = await b.get(`${BASE}/rss/manga/${id}`);
      for (const it of rss.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
        const link = (it[1].match(/watch\/(mg\d+)/) || [])[1];
        const pub = decodeHtml((it[1].match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '');
        if (link) dates.set(link, jstDate(pub));
      }
    } catch { /* RSSがなければ日付なし */ }
    const chapters = [];
    for (const m of page.matchAll(/<div class="episode" data-number="(\d+)"[\s\S]*?<div class="title"><a href="\/watch\/(mg\d+)">([\s\S]*?)<\/a>/g)) {
      const raw = decodeHtml(m[3]);
      const lm = raw.match(/^(第[\d０-９]+話|[\d０-９]+話|#[\d０-９]+|最終話|番外編[^\s　]*)[\s　]*(.*)$/);
      chapters.push({ cid: m[2], label: lm ? lm[1].normalize('NFKC') : raw, subtitle: lm ? lm[2] : '', date: dates.get(m[2]) || null, badge: null, n: Number(m[1]) });
    }
    chapters.sort((a, b) => a.n - b.n);
    const total = chapters.length ? Math.max(...chapters.map(c => c.n)) : null;
    const authors = decodeHtml((page.match(/class="author_name"[^>]*>([\s\S]*?)</) || [])[1] || '').split(/[/／,、]/).map(s => s.trim()).filter(Boolean);
    return { title: '', authors, total, schedule: '', next_update: null, chapters: chapters.map(({ n, ...c }) => c), volumes: [] };
  }

  return { site: { ...site, browser: false, minList: 1 }, idFromUrl, listSerials, readTitle };
}

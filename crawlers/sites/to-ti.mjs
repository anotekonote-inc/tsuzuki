// トーチweb（リイド社） https://to-ti.in/
// robots.txt（2026-12-27 確認）：管理画面以外は許可し、サイトマップを公開している。サイト内に自動アクセスを禁じる規約は見当たらない。
// 読むもの：連載一覧（/product）と作品ページ（作品名・話の名前・更新日）。画像は色を取るためだけに使い、保存しない。
// 話ごとの公開日はページにないため、最新の更新日だけを最新話に付ける。
import { decodeHtml } from '../lib.mjs';
const BASE = 'https://to-ti.in';
export const site = { site_id: 'to-ti', name: 'トーチweb', url: BASE + '/', host: 'to-ti.in', publisher: 'リイド社', browser: false };
export const idFromUrl = u => (u.match(/to-ti\.in\/product\/([\w%-]+)/) || [])[1] || null;
const bare = s => decodeHtml(s).replace(/^「([\s\S]+)」$/, '$1').trim();
const dateOf = s => { const m = s.match(/'(\d{2})\/(\d{1,2})\/(\d{1,2})/); return m ? `20${m[1]}/${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}` : null; };

export async function listSerials(b) {
  const out = new Map();
  const html = await b.get(`${BASE}/product`);
  for (const m of html.matchAll(/<article>([\s\S]*?)<\/article>/g)) {
    const url = (m[1].match(/href="(https:\/\/to-ti\.in\/product\/[^"]+)"/) || [])[1];
    const title = bare((m[1].match(/<h3>([\s\S]*?)<\/h3>/) || [])[1]);
    if (url && title) out.set(idFromUrl(url), { title, url, list_date: dateOf(m[1]) || '', thumb: (m[1].match(/<img src="([^"]+)"/) || [])[1] });
  }
  // 一覧の最初のページにない作品は、サイトマップから拾う
  for (const m of (await b.get(`${BASE}/wp-sitemap-posts-product-1.xml`)).matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const id = idFromUrl(m[1]);
    if (id && !out.has(id)) out.set(id, { title: '', url: m[1], list_date: '' });
  }
  return out;
}

export async function readTitle(b, url) {
  const html = await b.get(url);
  const head = html.slice(html.indexOf('work_detail'));
  const title = bare((head.match(/<h3>([\s\S]*?)<\/h3>/) || [])[1]);
  if (!title) throw new Error('作品名を読み取れませんでした');
  const ep = (head.match(/<div class="episode">([\s\S]*?)<\/div>/) || [])[1] || '';
  const chapters = [...ep.matchAll(/href="https:\/\/to-ti\.in\/story\/([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(m => {
    const t = decodeHtml(m[2]).replace(/\s+/g, ' ');
    const n = t.match(/^(第\s*[\d０-９]+\s*話)\s*(.*)$/);
    return { cid: decodeURIComponent(m[1]), label: n ? n[1] : t, subtitle: n ? n[2].replace(/^「(.+)」$/, '$1') : '', date: null, badge: null };
  }).filter(c => c.label && !/単行本|特典|発売|お知らせ/.test(c.label));
  if (chapters.length) chapters.at(-1).date = dateOf(head);
  const profile = head.slice(head.indexOf('class="profile"'), head.indexOf('ki-title') > 0 ? head.indexOf('ki-title') : undefined);
  const authors = [...profile.matchAll(/class="(?:author|name)"[^>]*>([\s\S]*?)</g)].map(m => decodeHtml(m[1]).replace(/[（(][ぁ-んァ-ヶA-Za-zー・\s　]+[）)]$/, '')).filter((a, i, l) => a && l.indexOf(a) === i).slice(0, 3);
  return { title, authors, chapters, volumes: [], total: chapters.length, schedule: '', next_update: null,
    thumb: (html.match(/content='([^']+)' property='og:image'/) || [])[1] };
}

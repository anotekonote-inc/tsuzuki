// ブンコミ（文春オンライン） https://bunshun.jp/feature/comic
// 確認（2026-12-27）：robots.txt は検索とプレビューだけを拒否。規約で禁じているのは「自動化された手段による申込み・登録」で、読むことの禁止ではない。
// 読むもの：漫画の一覧ページ（作品名・URL・画像）と、作品ページの更新日。紹介文と記事の題名は取らない。作者はページに決まった形で出ていないため空。
import { decodeHtml } from '../lib.mjs';
const BASE = 'https://bunshun.jp';
export const site = { site_id: 'bunshun', name: 'ブンコミ', url: BASE + '/', host: 'bunshun.jp', publisher: '文藝春秋', browser: false };
export const idFromUrl = u => (u.match(/bunshun\.jp\/category\/([\w-]+)/) || [])[1] || null;

export async function listSerials(b) {
  const out = new Map();
  const html = await b.get(`${BASE}/feature/comic`);
  for (const m of html.matchAll(/<a[^>]+href="\/category\/([\w-]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    if (out.has(m[1])) continue;
    const img = m[2].match(/<img[^>]+src="([^"]+)"[^>]*alt="([^"]*)"/) || [];
    const title = decodeHtml((m[2].match(/title-inner">([\s\S]*?)<\/span>/) || [])[1] || img[2] || '');
    if (title) out.set(m[1], { title, url: `${BASE}/category/${m[1]}`, list_date: '', thumb: /^https:/.test(img[1] || '') ? img[1] : undefined });
  }
  return out;
}

export async function readTitle(b, url) {
  const html = await b.get(url);
  const og = k => decodeHtml((html.match(new RegExp(`<meta property="og:${k}" content="([^"]*)"`)) || [])[1] || '');
  const title = og('title').split(' | ')[0].trim();
  if (!title) throw new Error('作品名を読み取れませんでした');
  const dates = [...new Set([...html.matchAll(/(20\d{2}\/\d{2}\/\d{2})/g)].map(m => m[1]))].sort();
  const last = dates.at(-1);
  return { title, authors: [], volumes: [], total: null, schedule: '', next_update: null, thumb: og('image') || undefined, generic: true,
    // 1年以上更新のない作品は、連載が終わったとみなす
    ...(last && Date.now() - Date.parse(last.replaceAll('/', '-')) > 365 * 864e5 ? { status: 'finished' } : {}),
    chapters: dates.map(d => ({ cid: d.replaceAll('/', ''), label: '更新回', subtitle: '', date: d, badge: null })) };
}

// ゴラクうぇぶ！（日本文芸社） https://gorakuweb.com/
// 確認（2026-12-26）：robots.txt で禁止なし。規約に巡回の禁止は見つからず。
// 連載一覧（/series）に作品名・作者・更新日・作品画像が並ぶので、一覧だけを読む（作品ページは開かない）。話の一覧は取らない。
import { decodeHtml } from '../lib.mjs';
export const site = { site_id: 'gorakuweb', name: 'ゴラクうぇぶ！', url: 'https://gorakuweb.com/', host: 'gorakuweb.com', publisher: '日本文芸社', browser: false };
const BASE = 'https://gorakuweb.com';
export const idFromUrl = (url) => (url.match(/gorakuweb\.com\/episode\/(\d+)\//) || [])[1] || null;
export async function listSerials(b) {
  const html = await b.get(`${BASE}/series`);
  const out = new Map();
  for (const m of html.matchAll(/<a[^>]+href="episode\/(\d+)\/(\d+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const [, sid, eid, inner] = m;
    if (out.has(sid)) continue;
    const title = decodeHtml((inner.match(/<h3[^>]*>([\s\S]*?)<\/h3>/) || [])[1] || '');
    const author = decodeHtml((inner.match(/<h4[^>]*>([\s\S]*?)<\/h4>/) || [])[1] || '');
    const date = (inner.match(/(\d{4}\/\d{2}\/\d{2}) 更新/) || [])[1] || '';
    const thumb = (inner.match(/<img[^>]+src="(https:[^"]+)"/) || [])[1];
    if (title) out.set(sid, { title, url: `${BASE}/episode/${sid}/${eid}`, author, list_date: date, thumb });
  }
  return out;
}
// 一覧で分かることだけを使う（作品ページは開かない）
export async function readTitle() { return { title: '', authors: [], total: null, schedule: '', next_update: null, chapters: [], volumes: [], generic: true }; }

// 小学館 新人コミック大賞 https://shincomi.shogakukan.co.jp/
// 確認（2026-12-30）：robots.txt なし（404）。ページに自動の読み取りを断る記載は見つからず（このサイトだけの利用規約のページも見当たらない）。
// 「これまでの受賞者」の一覧から、詳しいページのある回（第80回〜）を見つけ、回ごとのページで、読める受賞作の作品名・作者・URLだけを取る。
// 年齢・都道府県・審査員評は取らない。読めない作品（奨励金など）は入れない。結果は変わらないので、一度読んだ回は読み直さない（総点検のときの最新の回だけ別）。
import { decodeHtml } from '../lib.mjs';
import { names } from '../list-site.mjs';

export const site = { site_id: 'shincomi', name: '小学館 新人コミック大賞', url: 'https://shincomi.shogakukan.co.jp/', host: 'shincomi.shogakukan.co.jp', publisher: '小学館', browser: false, minList: 0 };
const BASE = 'https://shincomi.shogakukan.co.jp';
export const idFromUrl = (url) => { const m = url.match(/shincomi\.shogakukan\.co\.jp\/viewer\/(\d+)\/(\d+)\/(\d+)\.html/); return m ? m.slice(1).join('-') : null; };

// 連載はない。partial＝一覧の一部しか見ていない（前の回の作品を「消えた」とみなさない）
export async function listSerials() { return Object.assign(new Map(), { partial: true }); }

export function readRound(html, round) {
  const out = new Map();
  for (const m of html.matchAll(/<p class="read"><a href="([^"]+)"[\s\S]*?<h4>([\s\S]*?)<\/h4>([\s\S]*?)(?=<p class="read">|<\/section>|$)/g)) {
    const url = new URL(m[1], BASE).href, id = idFromUrl(url);
    const t = decodeHtml(m[2].replace(/<small>[\s\S]*?<\/small>/g, '')).replace(/\s+/g, ' ').match(/^[「『](.+)[」』]\s*(.*)$/);
    if (!id || !t || out.has(id)) continue;
    const img = (m[3].match(/<img[^>]+src="([^"]+)"/) || [])[1];
    // 作者名のあとに続く「（25歳・東京都）」「特別育成金 25万円」は取らない
    const author = names(t[2].replace(/[（(][^）)]*[歳都道府県][^）)]*[）)]/g, '').replace(/\s*特別育成金.*$/, '')).join('、');
    out.set(id, { title: t[1].trim(), url, author, thumb: img ? new URL(img, BASE).href : undefined, listOnly: true, award: true, round });
  }
  return out;
}

export async function listOneshots(b, { titles = {}, mode = 'light' } = {}) {
  const out = new Map();
  const list = await b.get(`${BASE}/winner/list.html`);
  const rounds = [...new Set([...list.matchAll(/<p class="detail">\s*<a href="(?:\/winner\/)?(\d+)\/"/g)].map(m => Number(m[1])))].sort((a, c) => c - a);
  if (!rounds.length) throw new Error('受賞作の回の一覧を読み取れませんでした。画面の作りが変わった可能性があります');
  const done = new Set(Object.values(titles).map(t => t.round));
  for (const r of rounds) {
    if (done.has(r) && !(mode === 'full' && r === rounds[0])) continue;
    try { for (const [id, v] of readRound(await b.get(`${BASE}/winner/${r}/`), r)) out.set(id, v); }
    catch (e) { console.log(`  第${r}回を読めませんでした：${e.message}`); }
  }
  return out;
}

export async function readTitle() { throw new Error('作品のページは読みません'); }

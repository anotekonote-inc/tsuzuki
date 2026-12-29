// きら星ポータル（COMICメテオ・COMICポラリス ほか。フレックスコミックス） https://kirapo.jp/
// 確認（2026-12-26）：robots.txt で禁止なし。規約に巡回の禁止は見つからず。
// サイトマップの /comics/<番号> は単行本1冊ごとのページなので、「第N巻」を外した作品名で1作品にまとめる。
import { makeSitemapSite, cut } from './sitemap-generic.mjs';
import { decodeHtml } from '../lib.mjs';
const g = makeSitemapSite({ site_id: 'kirapo', thumbVersion: 2, name: 'きら星ポータル', url: 'https://kirapo.jp/', host: 'kirapo.jp', publisher: 'フレックスコミックス' }, {
  sitemaps: ['https://kirapo.jp/sitemap.xml'], workRe: /kirapo\.jp\/comics\/(\d+)$/,
  // このサイトは作品ごとの画像の名前が ogp_… なので、そのまま使う
  pickImage: (og) => og,
  // 「危ノーマル系女子 第1巻 / 真田ジューイチ / COMICメテオ - きら星ポータル きらポ」
  parse: (t) => {
    const parts = t.replace(/\s*-\s*きら星ポータル.*$/, '').split(' / ').map(s => s.trim());
    const title = (parts[0] || '').replace(/\s*第?\d+巻$/, '').replace(/\s*\(\d+\)$/, '').trim();
    return { title, authors: parts.slice(1, -1) };
  },
});
export const { site, idFromUrl, listSerials } = g;

// 新人賞（メテオ・ポラリス彗星賞など）の受賞作。ジャンル「新人賞」の一覧から作品名とURLを取り、作品ページで作者と掲載日を1回だけ読む
// （前にあった COMICメテオ・COMICポラリス のそれぞれの受賞作ページは、いまはこのサイトに移って、なくなっている）
export async function listOneshots(b) {
  const out = new Map();
  let html;
  try { html = await b.get('https://kirapo.jp/titles?genre=1000021'); } catch (e) { console.log(`  新人賞の一覧を読めませんでした：${e.message}`); return out; }
  if (!/ジャンル「新人賞」の作品/.test(html)) { console.log('  ※新人賞の一覧の作りが変わった可能性があります'); return out; }
  for (const m of html.matchAll(/<a href="(https:\/\/kirapo\.jp\/other\/titles\/([\w-]+))">\s*<img[^>]*\ssrc="([^"]+)"[^>]*\salt="([^"]*)"/g)) {
    const title = decodeHtml(m[4]);
    if (title) out.set(`other-${m[2]}`, { title, url: m[1], thumb: decodeHtml(m[3]), award: true });
  }
  return out;
}

export async function readTitle(b, url, known) {
  if (!url.includes('/other/titles/')) return g.readTitle(b, url, known);
  const html = await b.get(url);
  const title = cut(decodeHtml((html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || ''), ' / ');
  if (!title) throw new Error('作品名を読み取れませんでした');
  const authors = [...html.matchAll(/href="https:\/\/kirapo\.jp\/authors\/\d+"[^>]*>([\s\S]*?)<\/a>/g)].map(m => decodeHtml(m[1]).replace(/^[^：:]{1,8}[：:]\s*/, '')).filter(Boolean);
  const d = decodeHtml(html.replace(/<script[\s\S]*?<\/script>/g, '')).match(/(20\d{2})年(\d{1,2})月(\d{1,2})日\s*更新/);
  return { title, authors: [...new Set(authors)], total: 1, schedule: '', next_update: null, volumes: [], oneshot: true,
    chapters: [{ cid: null, label: '読切', subtitle: '', date: d ? `${d[1]}/${d[2].padStart(2, '0')}/${d[3].padStart(2, '0')}` : null, badge: null }] };
}

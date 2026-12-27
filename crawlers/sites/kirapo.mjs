// きら星ポータル（COMICメテオ・COMICポラリス ほか。フレックスコミックス） https://kirapo.jp/
// 確認（2026-12-26）：robots.txt で禁止なし。規約に巡回の禁止は見つからず。
// サイトマップの /comics/<番号> は単行本1冊ごとのページなので、「第N巻」を外した作品名で1作品にまとめる。
import { makeSitemapSite } from './sitemap-generic.mjs';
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
export const { site, idFromUrl, listSerials, readTitle } = g;

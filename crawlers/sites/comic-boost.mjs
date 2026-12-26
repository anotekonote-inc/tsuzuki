// comicブースト（幻冬舎コミックス） https://comic-boost.com/
// 確認（2026-12-26）：robots.txt で /content/ は禁止なし。規約に巡回の禁止は見つからず。
import { makeSitemapSite, cut } from './sitemap-generic.mjs';
const g = makeSitemapSite({ site_id: 'comic-boost', name: 'comicブースト', url: 'https://comic-boost.com/', host: 'comic-boost.com', publisher: '幻冬舎コミックス' }, {
  sitemaps: ['https://comic-boost.com/sitemap.xml'], workRe: /comic-boost\.com\/content\/(\d+)$/,
  parse: (t) => ({ title: cut(t, '｜comicブースト', '｜') }),
});
export const { site, idFromUrl, listSerials, readTitle } = g;

// COMIC熱帯 https://www.comicnettai.com/
// 確認（2026-12-26）：robots.txt で /book/ は禁止なし。規約に巡回の禁止は見つからず。
import { makeSitemapSite } from './sitemap-generic.mjs';
const g = makeSitemapSite({ site_id: 'comic-nettai', name: 'COMIC熱帯', url: 'https://www.comicnettai.com/', host: 'comicnettai.com', publisher: '' }, {
  sitemaps: ['https://www.comicnettai.com/sitemap.xml'], workRe: /comicnettai\.com\/book\/(\d+)$/,
  // 「グレイト トレイラーズ - 宮川輝 | COMIC熱帯｜…」
  parse: (t) => { const m = t.split(' | ')[0].split(' - '); return { title: m[0].trim(), authors: m.slice(1).join(' - ').split(/[、,]/).map(s => s.trim()).filter(Boolean) }; },
});
export const { site, idFromUrl, listSerials, readTitle } = g;

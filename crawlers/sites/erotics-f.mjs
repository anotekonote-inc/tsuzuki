// マンガ・エロティクス・エフ（太田出版） https://erotics-f.com/
// 確認（2026-12-26）：robots.txt で禁止なし。規約ページは見つからず。
// サイトマップの話ごとのページ（/rensai/<作品>-s<番号>）を作品ごとにまとめ、題名の『』の中を作品名にする。
import { makeSitemapSite } from './sitemap-generic.mjs';
const g = makeSitemapSite({ site_id: 'erotics-f', name: 'マンガ・エロティクス・エフ', url: 'https://erotics-f.com/', host: 'erotics-f.com', publisher: '太田出版' }, {
  sitemaps: ['https://erotics-f.com/sitemap.xml'], workRe: /erotics-f\.com\/rensai\/([a-z0-9-]+?)-s\d+$/,
  // 「小骨トモの新連載！『かわいくないかわいいあの子』第４話」
  parse: (t) => { const m = t.match(/『([^』]+)』/); return m ? { title: m[1] } : null; },
});
export const { site, idFromUrl, listSerials, readTitle } = g;

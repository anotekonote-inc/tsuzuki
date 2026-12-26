// ジャンプTOON（集英社） https://jumptoon.com/
// 確認（2026-12-26）：robots.txt で禁止なし。規約の禁止は「BOTなどでサービスを不正に操作する行為」で、読むことの禁止ではない。
// タテヨミ連載（/series/S…）だけを対象にする（/series/JCT… などは単行本の販売ページ）。
import { makeSitemapSite, cut } from './sitemap-generic.mjs';
const g = makeSitemapSite({ site_id: 'jumptoon', name: 'ジャンプTOON', url: 'https://jumptoon.com/', host: 'jumptoon.com', publisher: '集英社' }, {
  sitemaps: ['https://static.jumptoon.com/sitemap/index.xml'], workRe: /jumptoon\.com\/series\/(S\d+)\/$/,
  parse: (t) => ({ title: cut(t, ' | ').replace(/【タテヨミ】$/, '').trim() }),
});
export const { site, idFromUrl, listSerials, readTitle } = g;

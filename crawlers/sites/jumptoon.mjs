// ジャンプTOON（集英社） https://jumptoon.com/
// 確認（2026-12-26）：robots.txt で禁止なし。規約の禁止は「BOTなどでサービスを不正に操作する行為」で、読むことの禁止ではない。
// タテヨミ連載（/series/S…）だけを対象にする（/series/JCT… などは単行本の販売ページ）。
import { makeSitemapSite, cut } from './sitemap-generic.mjs';
const g = makeSitemapSite({ site_id: 'jumptoon', thumbVersion: 2, name: 'ジャンプTOON', url: 'https://jumptoon.com/', host: 'jumptoon.com', publisher: '集英社' }, {
  sitemaps: ['https://static.jumptoon.com/sitemap/index.xml'], workRe: /jumptoon\.com\/series\/(S\d+)\/$/,
  // 共有用の画像がサイト共通のものの作品は、ページ内の作品画像（1話目のサムネイルなど）を使う
  pickImage: (og, html, url) => /assets\.jumptoon\.com\/series\//.test(og) ? og
    : (html.match(new RegExp(`https://assets\\.jumptoon\\.com/series/${url.match(/series\/(S\d+)/)[1]}/[^"'\\\\ ?&]+`)) || [])[0] || '',
  parse: (t) => ({ title: cut(t, ' | ').replace(/【タテヨミ】$/, '').trim() }),
});
export const { site, idFromUrl, listSerials, readTitle } = g;

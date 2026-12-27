// サイコミ（Cygames） https://cycomi.com/
// 確認（2026-12-26）：robots.txt は全体を許可。規約の禁止は「BOTなどでサービスを不正に操作する行為」で、読むことの禁止ではない。
import { makeSitemapSite, cut } from './sitemap-generic.mjs';
const g = makeSitemapSite({ site_id: 'cycomi', thumbVersion: 2, name: 'サイコミ', url: 'https://cycomi.com/', host: 'cycomi.com', publisher: 'Cygames' }, {
  sitemaps: ['https://cycomi.com/sitemap.xml'], workRe: /cycomi\.com\/title\/(\d+)$/,
  // 作品ごとの画像が twitter_card という場所に置かれている
  pickImage: (og) => og,
  parse: (t) => ({ title: cut(t, ' | ') }),
});
export const { site, idFromUrl, listSerials, readTitle } = g;

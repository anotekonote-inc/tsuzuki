// ナナイロコミックス https://7irocomics.jp/
// 確認（2026-12-26）：robots.txt で禁止なし。規約ページは見つからず。
import { makeSitemapSite } from './sitemap-generic.mjs';
const g = makeSitemapSite({ site_id: 'nanairo', name: 'ナナイロコミックス', url: 'https://7irocomics.jp/', host: '7irocomics.jp', publisher: '' }, {
  sitemaps: ['https://7irocomics.jp/sitemap.xml'], workRe: /7irocomics\.jp\/comics\/(content\d+)\/$/,
  parse: (t) => ({ title: t.replace(/^ナナイロコミックス[│|｜]\s*/, '').trim() }),
});
export const { site, idFromUrl, listSerials, readTitle } = g;

// ツイ4（星海社） https://sai-zen-sen.jp/comics/twi4/
// 確認（2026-12-26）：robots.txt で禁止なし。規約ページは見つからず。
// サイトマップの話ごとのページ（/comics/twi4/<作品>/<番号>.html）を作品ごとにまとめ、題名の『』の中を作品名にする。座談会などは除く。
import { makeSitemapSite } from './sitemap-generic.mjs';
const g = makeSitemapSite({ site_id: 'twi4', name: 'ツイ4', url: 'https://sai-zen-sen.jp/comics/twi4/', host: 'sai-zen-sen.jp', publisher: '星海社' }, {
  sitemaps: ['https://sai-zen-sen.jp/sitemap.xml'], workRe: /sai-zen-sen\.jp\/comics\/twi4\/(?!zadankai)([a-z0-9-]+)\/\d+\.html$/,
  // 「ネト麻弁慶 -『Fate/mahjong night 聖杯戦争』サテー 原作／TYPE-MOON | ツイ４ | 最前線」
  parse: (t) => { const m = t.match(/『([^』]+)』\s*(.*?)\s*\|/); return m ? { title: m[1], authors: m[2] ? m[2].split(/\s+/).map(s => s.replace(/^[^／]*／/, '')).filter(Boolean) : [] } : null; },
});
export const { site, idFromUrl, listSerials, readTitle } = g;

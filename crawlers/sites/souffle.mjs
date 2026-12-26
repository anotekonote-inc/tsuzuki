// Souffle（スーフル。ぶんか社） https://souffle.life/
// 確認（2026-12-26）：robots.txt で禁止なし。規約に巡回の禁止は見つからず。
// サイトマップの話ごとのページ（/manga/<作品>/<日付>/）を作品ごとにまとめ、最新の話のページの題名から作品名を取る。
import { makeSitemapSite } from './sitemap-generic.mjs';
const g = makeSitemapSite({ site_id: 'souffle', name: 'Souffle', url: 'https://souffle.life/', host: 'souffle.life', publisher: 'ぶんか社' }, {
  sitemaps: ['https://souffle.life/sitemap.xml'], workRe: /souffle\.life\/manga\/([a-z0-9-]+)\/\d+\/$/,
  // 「#6 凪のお暇 | Souffle（スーフル）」
  parse: (t) => ({ title: t.split(' | ')[0].replace(/^#\S+\s+/, '').trim() }),
});
export const { site, idFromUrl, listSerials, readTitle } = g;

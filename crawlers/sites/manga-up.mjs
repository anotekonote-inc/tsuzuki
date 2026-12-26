// マンガUP!（スクウェア・エニックス） https://www.manga-up.com/
// 確認（2026-12-26）：robots.txt は全体を許可。規約に巡回の禁止は見つからず。
import { makeSitemapSite } from './sitemap-generic.mjs';
const g = makeSitemapSite({ site_id: 'manga-up', name: 'マンガUP!', url: 'https://www.manga-up.com/', host: 'manga-up.com', publisher: 'スクウェア・エニックス', maxPerRun: 1500 }, {
  sitemaps: ['https://www.manga-up.com/sitemap.xml'], workRe: /manga-up\.com\/titles\/(\d+)$/,
  // 「相沢さん増殖（敷誠一）を無料で読むならマンガＵＰ！ SQUARE ENIX」
  parse: (t) => {
    const i = t.indexOf('を無料で読むなら');
    const head = (i >= 0 ? t.slice(0, i) : t).trim();
    // 最後の「（…）」が作者。中にさらに（）が入ることがあるので、対応するかっこを数えて探す
    if (!head.endsWith('）')) return { title: head };
    let depth = 0, k = head.length - 1;
    for (; k >= 0; k--) { if (head[k] === '）') depth++; else if (head[k] === '（' && --depth === 0) break; }
    if (k <= 0) return { title: head };
    const authors = head.slice(k + 1, -1).replace(/[（(][^）)]*[）)]/g, '').split(/[、,／/]/).map(s => s.trim()).filter(Boolean);
    return { title: head.slice(0, k).trim(), authors };
  },
});
export const { site, idFromUrl, listSerials, readTitle } = g;

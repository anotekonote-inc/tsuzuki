// SHURO（マガジンハウス） https://shuro.world/  確認（2026-12-27）：robots.txt に禁止なし。利用規約のページは見つからなかった
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'shuro', name: 'SHURO', url: 'https://shuro.world/', host: 'shuro.world', publisher: 'マガジンハウス' },
  link: /^\/manga\/([\w-]+)\/?$/, url: id => `https://shuro.world/manga/${id}/`,
  pages: ['https://shuro.world/'],
  fields: {
    title: h => /<p[^>]*>MANGA<\/p>/.test(h) ? pick(h, /<h2[^>]*>([\s\S]*?)<\/h2>/).replace(/^.*(マンガ賞|漫画賞)$/, '') : '',
    author: h => pick(h, /<\/h2>\s*<div[^>]*>\s*<p>([\s\S]*?)<\/p>/),
    date: h => pick(h, /<p>(20\d{2}年\d+月\d+日)<\/p>/),
    schedule: h => { const m = decodeURIComponent(JSON.stringify(h)).replace(/\\+u([0-9a-f]{4})/gi, (_, x) => String.fromCharCode(parseInt(x, 16))).normalize('NFKC').match(/毎月(\d+)日/); return m ? `毎月${m[1]}日` : ''; },
  },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

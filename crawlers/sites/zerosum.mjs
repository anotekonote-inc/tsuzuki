// ゼロサムオンライン（一迅社） https://zerosumonline.com/  確認（2026-12-27）：robots.txt に禁止なし。利用規約のページは見つからなかった
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'zerosum', name: 'ゼロサムオンライン', url: 'https://zerosumonline.com/', host: 'zerosumonline.com', publisher: '一迅社', browser: true },
  link: /^\/detail\/([\w-]+)$/, url: id => `https://zerosumonline.com/detail/${id}`,
  pages: ['https://zerosumonline.com/works/series'],
  fields: { title: h => pick(h, /_title">([\s\S]*?)<\/p>/), author: h => pick(h, /_description">([\s\S]*?)<\/p>/), date: h => pick(h, /_update_time">([\s\S]*?)<\/p>/) },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

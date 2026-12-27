// マンガ5（レベルファイブ） https://manga-5.com/  確認（2026-12-27）：robots.txt・利用規約に自動の読み取りを禁じる記載なし
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'manga-5', name: 'マンガ5', url: 'https://manga-5.com/', host: 'manga-5.com', publisher: 'レベルファイブ' },
  link: /^\/content\/(\d+)$/, url: id => `https://manga-5.com/content/${id}`,
  pages: { url: n => `https://manga-5.com/series?p=${n}`, light: 10, max: 10 },
  fields: {
    title: h => pick(h, /<h3 class="title">([\s\S]*?)<\/h3>/).replace(/（完結）$/, ''),
    kind: h => /（完結）\s*<\/h3>/.test(h) ? '完結' : '',
    author: h => [...h.matchAll(/<li class="author">([\s\S]*?)<\/li>/g)].map(m => m[1].trim()).join('、'),
    schedule: h => (h.match(/＜(毎週.曜)/) || [])[1] || '',
  },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

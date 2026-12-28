// コロナEX（TOブックス） https://to-corona-ex.com/  確認（2026-12-27）：robots.txt・利用規約に自動の読み取りを禁じる記載なし
// 一覧はスクロールで足されるので、五十音の行ごとのページ（10ページ）を読む
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'corona-ex', name: 'コロナEX', url: 'https://to-corona-ex.com/', host: 'to-corona-ex.com', publisher: 'TOブックス' },
  link: /^\/comics\/(\d+)$/, url: id => `https://to-corona-ex.com/comics/${id}`,
  pages: ['', ...'あかさたなはまやらわ'].map(k => `https://to-corona-ex.com/comics${k ? `?kanaColumn=${encodeURIComponent(k)}` : ''}`),
  fields: {
    tags: (h, c) => { const m = c.raw.replace(/\\"/g, '"').match(new RegExp(`"genres":\\[([^\\]]*)\\][^\\[\\]]{0,80}?"id":"${c.id}"`)); return m ? [...m[1].matchAll(/"name":"([^"]+)"/g)].map(x => x[1]) : []; },
    author: h => pick(h, /<\/h3><div[^>]*>([\s\S]*?)<\/div>/),
  },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

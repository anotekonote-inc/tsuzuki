// マンガMee（集英社） https://manga-mee.jp/  確認（2026-12-27）：robots.txt・利用規約に自動の読み取りを禁じる記載なし。「今日の更新」だけを読む（毎日少しずつ増える）
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'manga-mee', name: 'マンガMee', url: 'https://manga-mee.jp/', host: 'manga-mee.jp', publisher: '集英社' },
  link: /^\/detail\/(\d+)$/, url: id => `https://manga-mee.jp/detail/${id}`,
  pages: { url: () => 'https://manga-mee.jp/title-list/todaysupdate', light: 1, max: 1 },
  fields: { title: h => pick(h, /<img[^>]+alt="([^"]+)"/), author: () => '' },
  read: (h, t) => { const s = pick(h, /<title>([\s\S]*?)<\/title>/); return t && s.startsWith(t + '(') ? s.slice(t.length + 1).split(')を読むなら')[0] : ''; },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

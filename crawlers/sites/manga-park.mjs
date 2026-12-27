// マンガPark（白泉社） https://manga-park.com/  確認（2026-12-27）：robots.txt・利用規約に自動の読み取りを禁じる記載なし
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'manga-park', name: 'マンガPark', url: 'https://manga-park.com/', host: 'manga-park.com', publisher: '白泉社' },
  link: /^\/title\/(\d+)$/, url: id => `https://manga-park.com/title/${id}`,
  pages: ['https://manga-park.com/series'],
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

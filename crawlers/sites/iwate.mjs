// コミックいわてWEB（岩手県） https://comiciwate.jp/  確認（2026-12-27）：robots.txt・サイトの方針に自動の読み取りを禁じる記載なし。短編の読切が中心なので、読切として読む
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'iwate', name: 'コミックいわてWEB', url: 'https://comiciwate.jp/', host: 'comiciwate.jp', publisher: '岩手県', minList: 0 },
  link: /^\/comic\/([\w-]+)\/$/, url: id => `https://comiciwate.jp/comic/${id}/`,
  pages: ['https://comiciwate.jp/comic/'],
  fields: { kind: () => '読切' },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

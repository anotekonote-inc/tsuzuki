// COMIPO COMICS https://comipo-comics.com/  確認（2026-12-27）：robots.txt に禁止なし。利用規約のページは見つからなかった
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'comipo', name: 'comipo comics', url: 'https://comipo-comics.com/', host: 'comipo-comics.com', publisher: '' },
  link: /^\/titles\/([^/]+)\/?$/, url: id => `https://comipo-comics.com/titles/${id}/`,
  fields: { tags: h => [...h.matchAll(/class="genre_item">([^<]+)</g)].map(m => m[1]) },
  pages: { url: n => `https://comipo-comics.com/status/ongoing/${n > 1 ? `page/${n}/` : ''}`, light: 2, max: 20 },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

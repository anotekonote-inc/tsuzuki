// ソラジマTOON https://sorajimatoon.com/  確認（2026-12-27）：robots.txt に禁止なし。規約は総則の前半だけ読めた（そこに禁止の記載なし。残りは未確認）
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'sorajima', name: 'ソラジマTOON', url: 'https://sorajimatoon.com/', host: 'sorajimatoon.com', publisher: 'ソラジマ' },
  link: /^\/comics\/(\w{20,})$/, url: id => `https://sorajimatoon.com/comics/${id}`,
  pages: ['https://sorajimatoon.com/comics?status=ONGOING'],
  fields: { title: h => pick(h, /<img[^>]+alt="([^"]+)"/), author: h => pick(h, /<p[^>]*>[^<]*<\/p>\s*<p[^>]*>([^<]*)<\/p>\s*<\/div>\s*<span/) },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

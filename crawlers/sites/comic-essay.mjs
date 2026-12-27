// コミックエッセイ劇場（KADOKAWA） https://www.comic-essay.com/  確認（2026-12-27）：robots.txt に禁止なし。利用規約のページは見つからなかった
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'comic-essay', name: 'コミックエッセイ劇場', url: 'https://www.comic-essay.com/', host: 'www.comic-essay.com', publisher: 'KADOKAWA' },
  link: /^\/episode\/(a?\d+)\/?$/, url: id => `https://www.comic-essay.com/episode/${id}/`,
  pages: { url: n => `https://www.comic-essay.com/comics/${n > 1 ? `page/${n}/` : ''}`, light: 2, max: 40 },
  fields: {
    title: h => pick(h, /<img alt="([^"]+)"/),
    date: h => pick(h, /head__date">([\s\S]*?)<\/div>/),
    kind: h => { const t = pick(h, /label--title">([\s\S]*?)<\/div>/); return /完結/.test(t) ? '完結' : /読切|読み切り/.test(t) ? '読切' : ''; },
  },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

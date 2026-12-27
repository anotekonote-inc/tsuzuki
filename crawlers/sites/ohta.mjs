// 太田出版 ウェブコミック https://webcomic.ohtabooks.com/  確認（2026-12-27）：robots.txt に禁止なし。利用規約のページは見つからなかった
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'ohta', name: '太田出版 ウェブコミック', url: 'https://webcomic.ohtabooks.com/', host: 'webcomic.ohtabooks.com', publisher: '太田出版' },
  link: /^\/(?!list|news|about|images)([\w-]+)\/$/, url: id => `https://webcomic.ohtabooks.com/${id}/`,
  pages: ['https://webcomic.ohtabooks.com/list/'],
  fields: {
    title: h => pick(h, /<dd class="title">([\s\S]*?)<\/dd>/),
    author: h => pick(h, /<dd class="detail">([\s\S]*?)<small/),
    kind: h => { const t = pick(h, /<span class="tag"[^>]*>([\s\S]*?)<\/span>/); return /読み切り|読切/.test(t) ? '読切' : /全話|完結/.test(t) ? '完結' : ''; },
  },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

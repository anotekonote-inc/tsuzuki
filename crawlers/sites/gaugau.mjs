// がうがうモンスター＋（双葉社） https://gaugau.futabanet.jp/  確認（2026-12-27）：robots.txt が断っているのは学習用のAIボットだけ
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'gaugau', name: 'がうがうモンスター＋', url: 'https://gaugau.futabanet.jp/', host: 'gaugau.futabanet.jp', publisher: '双葉社' },
  link: /^\/list\/work\/(\w+)/, url: id => `https://gaugau.futabanet.jp/list/work/${id}`,
  pages: { url: n => `https://gaugau.futabanet.jp/list/serial?page=${n}`, light: 2, max: 60 },
  fields: {
    title: h => pick(h, /<h4>([\s\S]*?)<\/h4>/),
    author: h => pick(h, /<\/h4>\s*<span>([\s\S]*?)<\/span>/),
    date: h => pick(h, /class="icon">([\s\S]*?)<\/div>/),
  },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

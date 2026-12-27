// yosumi https://yosumi.jp/  確認（2026-12-27）：robots.txt に禁止なし。利用規約のページは見つからなかった
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'yosumi', name: 'yosumi', url: 'https://yosumi.jp/', host: 'yosumi.jp', publisher: '', browser: true },
  link: /\/?comics\/(\w{20,})$/, url: id => `https://yosumi.jp/comics/${id}`,
  pages: ['https://yosumi.jp/comics'],
  fields: {
    title: h => pick(h, /<span class="text-xl[^"]*">([\s\S]*?)<\/span>/),
    author: h => pick(h.replace(/<[^>]+>/g, '、'), /、((?:漫画|作者|著者|作)[：:].*)/),
    date: h => pick(h, /<span>(20\d{2}\/\d+\/\d+)<\/span>/),
  },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

// COMIC FUZ（芳文社） https://comic-fuz.com/  確認（2026-12-27）：robots.txt・利用規約に自動の読み取りを禁じる記載なし。連載の一覧1ページだけを読む
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'comic-fuz', name: 'COMIC FUZ', url: 'https://comic-fuz.com/', host: 'comic-fuz.com', publisher: '芳文社', browser: true },
  link: /^\/manga\/(\d+)/, url: id => `https://comic-fuz.com/manga/${id}`,
  pages: ['https://comic-fuz.com/rensai'], wait: 6000, until: 'domcontentloaded',
  fields: { title: h => pick(h, /mangaName[^>]*>([\s\S]*?)<\/span>/), author: () => '', schedule: (h, c) => { const d = c.body.slice(0, c.at).match(/(.)曜日の連載作品一覧/g); return d ? `毎週${d.at(-1)[0]}曜（推定）` : ''; } },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

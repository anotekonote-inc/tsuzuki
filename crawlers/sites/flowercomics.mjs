// フラコミlike!（小学館） https://flowercomics.jp/  確認（2026-12-27）：robots.txt・利用規約に自動の読み取りを禁じる記載なし
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'flowercomics', name: 'フラコミlike!', url: 'https://flowercomics.jp/', host: 'flowercomics.jp', publisher: '小学館', browser: true },
  link: /^\/title\/(\d+)$/, url: id => `https://flowercomics.jp/title/${id}`,
  pages: ['https://flowercomics.jp/rensai'], tabs: true,
  fields: { title: h => pick(h, /<img[^>]+alt="([^"]+?) の作品サムネイル"/), author: () => '' },
  done: h => h.includes('この作品は完結しました'),
  read: h => pick(h, /<title>([\s\S]*?)<\/title>/).split(' | ').slice(3).join('、'),
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

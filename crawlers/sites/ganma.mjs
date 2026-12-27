// GANMA!（COMISMA） https://ganma.jp/web  確認（2026-12-27）：robots.txt・利用規約に自動の読み取りを禁じる記載なし
// 一覧は画像だけなので、作品名と作者は作品ページの共有用の題名（og:title）から1回だけ読む
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'ganma', name: 'GANMA!', url: 'https://ganma.jp/', host: 'ganma.jp', publisher: 'COMISMA' },
  link: /^\/web\/magazine\/([\w-]+)$/, url: id => `https://ganma.jp/web/magazine/${id}`,
  pages: ['https://ganma.jp/web'],
  fields: { title: () => '（読み取り待ち）', thumb: () => '' },
  read: h => pick(h, /<meta property="og:title" content="([^"]*)"/).split('｜').slice(2).join('、'),
  readName: h => pick(h, /<meta property="og:title" content="([^"]*)"/).split('｜')[0].replace(/^【公式】/, ''),
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

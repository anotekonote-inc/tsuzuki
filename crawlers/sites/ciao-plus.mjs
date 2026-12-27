// ちゃおプラス（小学館） https://ciao.shogakukan.co.jp/comics/  確認（2026-12-27）：robots.txt・利用規約に自動の読み取りを禁じる記載なし。まんがのトップに出ている作品だけを読む（毎日少しずつ増える）
import { makeListSite, pick } from '../list-site.mjs';
const m = makeListSite({
  site: { site_id: 'ciao-plus', name: 'ちゃおプラス', url: 'https://ciao.shogakukan.co.jp/', host: 'ciao.shogakukan.co.jp', publisher: '小学館', browser: true },
  link: /^\/comics\/title\/(\d+)/, url: id => `https://ciao.shogakukan.co.jp/comics/title/${id}`,
  pages: { url: () => 'https://ciao.shogakukan.co.jp/comics/', light: 1, max: 1 },
  fields: { title: h => pick(h, /<img[^>]+alt="([^"]+)"/), author: h => pick(h, /weekly-desc">([\s\S]*?)<\/p>/) },
});
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = m;

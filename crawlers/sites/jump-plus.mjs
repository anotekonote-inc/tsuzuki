// 少年ジャンプ＋（集英社） https://shonenjumpplus.com/
// 規約（利用規約）：巡回を名指しで禁じる条文はない。ただし「利用者が自ら個人的に利用する以外の目的で本サイトを利用する行為」
//   を禁じる条文があるため、収益化の前に集英社へ確認するのが安全（「巡回サイト」タブのメモに書いた）。
// robots.txt：なし（404）。公式のRSSだけを読む。
import { makeGigaViewer } from './gigaviewer.mjs';
const g = makeGigaViewer({ site_id: 'jump-plus', name: '少年ジャンプ＋', url: 'https://shonenjumpplus.com/', host: 'shonenjumpplus.com', publisher: '集英社' });
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = g;

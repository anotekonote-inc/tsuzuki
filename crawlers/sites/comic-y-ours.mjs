// COMIC Y-OURS https://comic-y-ours.com/
// 確認（2026-12-25）：robots.txt で巡回の禁止なし。規約ページは見つからず。サイトが自動のアクセスを断っていないことも確認済み。
// GigaViewer のサイトなので、公式のRSSだけを読む（共通部品：gigaviewer.mjs）。
import { makeGigaViewer } from './gigaviewer.mjs';
const g = makeGigaViewer({ site_id: 'comic-y-ours', name: 'COMIC Y-OURS', url: 'https://comic-y-ours.com/', host: 'comic-y-ours.com', publisher: '' });
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = g;

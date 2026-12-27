// くらげバンチ https://kuragebunch.com/
// 確認（2026-12-25）：robots.txt で巡回の禁止なし。規約に巡回の禁止なし。サイトが自動のアクセスを断っていないことも確認済み。
// GigaViewer のサイトなので、公式のRSSだけを読む（共通部品：gigaviewer.mjs）。
import { makeGigaViewer } from './gigaviewer.mjs';
const g = makeGigaViewer({ site_id: 'kuragebunch', name: 'くらげバンチ', url: 'https://kuragebunch.com/', host: 'kuragebunch.com', publisher: '新潮社' });
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = g;

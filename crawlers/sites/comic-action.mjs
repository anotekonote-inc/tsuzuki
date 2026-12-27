// webアクション https://comic-action.com/
// 確認（2026-12-25）：robots.txt で巡回の禁止なし。規約に巡回の禁止なし。robots.txtはAI系のボットだけ断っている。サイトが自動のアクセスを断っていないことも確認済み。
// GigaViewer のサイトなので、公式のRSSだけを読む（共通部品：gigaviewer.mjs）。
import { makeGigaViewer } from './gigaviewer.mjs';
const g = makeGigaViewer({ site_id: 'comic-action', name: 'webアクション', url: 'https://comic-action.com/', host: 'comic-action.com', publisher: '双葉社' });
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = g;

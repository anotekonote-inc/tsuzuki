// となりのヤングジャンプ https://tonarinoyj.jp/
// 確認（2026-12-25）：robots.txt で巡回の禁止なし。規約ページは見つからず（集英社）。サイトが自動のアクセスを断っていないことも確認済み。
// GigaViewer のサイトなので、公式のRSSだけを読む（共通部品：gigaviewer.mjs）。
import { makeGigaViewer } from './gigaviewer.mjs';
const g = makeGigaViewer({ site_id: 'tonarinoyj', name: 'となりのヤングジャンプ', url: 'https://tonarinoyj.jp/', host: 'tonarinoyj.jp', publisher: '集英社' });
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = g;

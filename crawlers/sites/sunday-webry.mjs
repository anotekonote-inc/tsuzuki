// サンデーうぇぶり（小学館） https://www.sunday-webry.com/
// 規約：巡回を名指しで禁じる条文はない。「営業、宣伝、広告、勧誘、その他営利を目的とする行為」を禁じる条文があるため、
//   収益化の前に確認するのが安全。robots.txt：なし（404）。公式のRSSだけを読む。
import { makeGigaViewer } from './gigaviewer.mjs';
const g = makeGigaViewer({ site_id: 'sunday-webry', name: 'サンデーうぇぶり', url: 'https://www.sunday-webry.com/', host: 'sunday-webry.com', publisher: '小学館' });
export const { site, idFromUrl, listSerials, listOneshots, listFinished, readTitle } = g;

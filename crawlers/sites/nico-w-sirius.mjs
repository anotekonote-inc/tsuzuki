// 水曜日のシリウス（ニコニコ漫画の公式レーベル） https://manga.nicovideo.jp/official/w_sirius
import { makeNico } from './niconico.mjs';
const g = makeNico('w_sirius', { site_id: 'nico-w-sirius', name: '水曜日のシリウス', url: 'https://manga.nicovideo.jp/official/w_sirius', host: 'manga.nicovideo.jp', publisher: '講談社' });
export const { site, idFromUrl, listSerials, readTitle } = g;

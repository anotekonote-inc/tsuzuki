// ダンガンコミックス（ニコニコ漫画の公式レーベル） https://manga.nicovideo.jp/official/dangan_c
import { makeNico } from './niconico.mjs';
const g = makeNico('dangan_c', { site_id: 'nico-dangan', name: 'ダンガンコミックス', url: 'https://manga.nicovideo.jp/official/dangan_c', host: 'manga.nicovideo.jp', publisher: '' });
export const { site, idFromUrl, listSerials, readTitle } = g;

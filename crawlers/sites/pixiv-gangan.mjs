// ガンガンpixiv（pixivコミックの掲載誌） https://comic.pixiv.net/magazines/182
import { makePixiv } from './pixiv-comic.mjs';
const g = makePixiv('182', { site_id: 'pixiv-gangan', name: 'ガンガンpixiv', url: 'https://comic.pixiv.net/magazines/182', host: 'comic.pixiv.net', publisher: 'スクウェア・エニックス' });
export const { site, idFromUrl, listSerials, readTitle } = g;

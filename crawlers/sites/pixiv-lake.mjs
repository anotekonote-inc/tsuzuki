// comic LAKE（pixivコミックの掲載誌） https://comic.pixiv.net/magazines/302
import { makePixiv } from './pixiv-comic.mjs';
const g = makePixiv('302', { site_id: 'pixiv-lake', name: 'comic LAKE', url: 'https://comic.pixiv.net/magazines/302', host: 'comic.pixiv.net', publisher: '' });
export const { site, idFromUrl, listSerials, readTitle } = g;

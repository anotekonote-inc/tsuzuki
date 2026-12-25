// ジーンピクシブ（pixivコミックの掲載誌） https://comic.pixiv.net/magazines/88
import { makePixiv } from './pixiv-comic.mjs';
const g = makePixiv('88', { site_id: 'pixiv-gene', name: 'ジーンピクシブ', url: 'https://comic.pixiv.net/magazines/88', host: 'comic.pixiv.net', publisher: 'KADOKAWA' });
export const { site, idFromUrl, listSerials, readTitle } = g;

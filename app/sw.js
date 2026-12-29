// ツヅキの Service Worker（ホーム画面に追加したアプリの裏方）
//
// やっていること
// - アプリ本体・作品データ：まずサーバーに取りに行き（いつも最新）、つながらないときだけ保存しておいた控えを使う。
//   → 電車の中など、電波がないときでも前回のデータで開ける
// - 話の一覧（data/chapters/）：同じく最新優先。控えは新しい順に 300 作品分まで（端末を圧迫しないため）
// - 表紙の画像とフォント：一度取ったら控えを使う（ほとんど変わらないため）
// - 昔の作品のデータ（data/classic*.json）：アプリ側が端末に残す（中身が変わったときだけ取り直す）。ここでは扱わない
// - ログインや同期（別のサイトへの通信）には手を出さない
//
// 控えの形を変えたときだけ VERSION を上げる（古い控えはまとめて消える）

const VERSION = 'v3';
const SHELL = `tsuzuki-shell-${VERSION}`;
const CHAPTERS = `tsuzuki-chapters-${VERSION}`;
const STATIC = `tsuzuki-static-${VERSION}`;
const CHAPTER_LIMIT = 300;

// 最初に入れておく、開くのに最低限必要なもの（ないものがあっても入れられた分だけ使う）
const PRECACHE = ['./', 'index.html', 'css/main.css', 'src/app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'data/master.json'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    await Promise.all(PRECACHE.map(p => cache.add(new Request(p, { cache: 'no-cache' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL, CHAPTERS, STATIC, 'tsuzuki-data-v1']); // tsuzuki-data-v1：昔の作品のデータ（src/classics.js が管理）
    for (const key of await caches.keys()) if (key.startsWith('tsuzuki-') && !keep.has(key)) await caches.delete(key);
    await self.clients.claim();
  })());
});

const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (FONT_HOSTS.has(url.hostname)) { event.respondWith(cacheFirst(req, STATIC)); return; }
  if (url.origin !== self.location.origin) return; // ログイン・同期などには手を出さない
  if (!url.pathname.startsWith(new URL('./', self.location).pathname)) return;
  if (/\/covers\/|\/icons\//.test(url.pathname)) { event.respondWith(cacheFirst(req, STATIC)); return; }
  // 昔の作品のデータ（数MB）は、アプリ側が中身の印つきで端末に残す（src/classics.js）。ここでは控えを作らない（二重に持たないため）
  if (/\/data\/classic[\w-]*\.json$/.test(url.pathname)) return;
  if (url.pathname.includes('/data/chapters/')) { event.respondWith(networkFirst(req, CHAPTERS, true)); return; }
  event.respondWith(networkFirst(req, SHELL, false));
});

// 最新優先。つながらないときは控え（話の一覧は ?v= を外して探す）
async function networkFirst(req, cacheName, ignoreSearch) {
  const cache = await caches.open(cacheName);
  // 話の一覧は ?v=（更新日）だけ違う控えが増えないよう、? より前で1つにまとめる
  const key = ignoreSearch ? req.url.split('?')[0] : req;
  try {
    // ブラウザが手元に残した古いファイルを使わないよう、毎回サーバーに確かめる（変わっていなければ通信量はわずか）
    const res = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' });
    if (res.ok) {
      cache.put(key, res.clone()).then(() => (ignoreSearch ? trim(cache) : null)).catch(() => {});
    }
    return res;
  } catch (e) {
    const hit = await cache.match(key)
      || (req.mode === 'navigate' ? await cache.match('index.html') || await cache.match('./') : null);
    if (hit) return hit;
    throw e;
  }
}

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') cache.put(req, res.clone()).catch(() => {});
  return res;
}

// 古いものから消して、上限の数にそろえる
async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - CHAPTER_LIMIT; i++) await cache.delete(keys[i]);
}

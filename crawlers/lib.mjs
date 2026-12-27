// 巡回の共通部品：ブラウザを開く・礼儀正しく間をあける・状態ファイルを読み書きする。
//
// 守ること（どのサイトでも同じ）
//   - サイトの画面を、人が見るのと同じように開いて、見えている事実（作品名・話の番号・日付など）だけを取る。
//     作品紹介の文章や画像は保存しない。サイト内部のAPIを直接呼ばない。
//   - 1ページ開くごとに数秒あける（REQUEST_GAP_MS）。画像・動画・フォント・広告や解析の通信は読み込まない。
//   - 名乗る（USER_AGENT にアプリのURLを入れる）。
import { chromium } from 'playwright';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

export const USER_AGENT = 'TsuzukiBot/0.1 (+https://app.anotekonote-inc.com/tsuzuki-manga/)';
export const REQUEST_GAP_MS = Number(process.env.REQUEST_GAP_MS || 4000);

export const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// 日本時間の「いま」を 2026-12-25T00:20:00+09:00 の形で
export function nowJst(d = new Date()) {
  return new Date(d.getTime() + 9 * 3600e3).toISOString().replace(/\.\d+Z$/, '+09:00');
}

export async function openBrowser(allowHost) {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const ctx = await browser.newContext({ userAgent: USER_AGENT, viewport: { width: 1280, height: 900 }, locale: 'ja-JP' });
  await ctx.route('**/*', route => {
    const req = route.request();
    const host = new URL(req.url()).hostname;
    const skip = ![allowHost].flat().some(h => host.endsWith(h)) || ['image', 'media', 'font'].includes(req.resourceType());
    return skip ? route.abort() : route.continue();
  });
  let last = 0;
  const page = await ctx.newPage();
  // 間をあけてから開く
  async function visit(url, until = 'networkidle') {
    const wait = last + REQUEST_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    for (let i = 0; i < 3; i++) {
      try {
        const res = await page.goto(url, { waitUntil: until, timeout: 45000 });
        if (res && res.status() >= 400) throw new Error(`HTTP ${res.status()}`);
        return page;
      } catch (e) {
        if (i === 2) throw e;
        await sleep(REQUEST_GAP_MS * (i + 2));
      }
    }
  }
  return { browser, page, visit, close: () => browser.close() };
}

export async function loadJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch { return fallback; }
}

export async function saveJson(path, obj) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(obj, null, 1) + '\n');
}

// ブラウザを使わず、ページやRSSをそのまま読むときの道具（サーバーが最初から中身を返すサイト向け。軽くて速い）
export function openFetcher() {
  let last = 0;
  async function get(url) {
    const wait = last + REQUEST_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    for (let i = 0; i < 4; i++) {
      try {
        const res = await fetch(url, { headers: { 'user-agent': USER_AGENT, 'accept-language': 'ja' }, signal: AbortSignal.timeout(30000) });
        if (res.status === 404 || res.status === 410) { const e = new Error(`HTTP ${res.status}`); e.final = true; throw e; }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.text();
      } catch (e) {
        if (i === 3 || e.final) throw e;
        // 混み合っている（503など）ときは、10秒・20秒・40秒と間をのばして試し直す
        await sleep(10000 * 2 ** i);
      }
    }
  }
  return { get, close: async () => {} };
}

export const decodeHtml = s => (s || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).trim();

// 日付を日本時間の 2026/12/25 の形に
export function jstDate(d) {
  const t = new Date(d);
  if (isNaN(t)) return null;
  return new Date(t.getTime() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '/');
}
